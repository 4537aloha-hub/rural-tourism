import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { RowDataPacket } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { contentHash, provenanceMetadata } from '../services/provenance.js';
import { provenanceSchema } from '../validators/provenance.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const BAIKE_KEYWORDS: Record<string, string[]> = {
  余村: ['安吉余村', '余村'],
  荻港村: ['荻港村', '荻港古村'],
  深澳村: ['深澳村', '深澳古村'],
  诸葛村: ['诸葛八卦村', '诸葛村'],
  大竹园村: ['大竹园村', '安吉大竹园村'],
  杨家堂村: ['杨家堂村'],
  北沟村: ['北沟村', '慕田峪长城'],
  西井峪村: ['西井峪村', '西井峪', '盘山'],
  南峪村: ['南峪村', '野三坡'],
  西湾村: ['西湾村', '碛口古镇'],
  美岱召村: ['美岱召村', '美岱召'],
  青山沟村: ['青山沟', '青山沟村'],
  奶头山村: ['奶头山村', '二道白河镇'],
  北极村: ['北极村', '漠河北极村'],
  中洪村: ['中洪村', '枫泾古镇'],
  南山村: ['南山竹海', '戴埠镇'],
  芦茨村: ['芦茨村'],
  西递村: ['西递村', '西递'],
  塔下村: ['塔下村'],
  神山村: ['神山村', '井冈山'],
  竹泉村: ['竹泉村'],
  重渡村: ['重渡沟', '重渡村'],
  尧治河村: ['尧治河村'],
  十八洞村: ['十八洞村'],
  逢简村: ['逢简水乡', '逢简村'],
  明仕村: ['明仕田园', '明仕村'],
  什寒村: ['什寒村'],
  大木村: ['大木花谷', '大木村'],
  战旗村: ['战旗村'],
  西江村: ['西江千户苗寨', '西江村'],
  古生村: ['古生村', '洱海'],
  扎西岗村: ['扎西岗村', '鲁朗林海'],
  袁家村: ['袁家村'],
  月牙泉村: ['月牙泉村', '月牙泉'],
  班彦村: ['班彦村'],
  原隆村: ['原隆村', '闽宁镇'],
  琼库什台村: ['琼库什台村', '琼库什台'],
};

interface BaikeImageResult {
  imageUrl: string;
  keyword: string;
  lemmaUrl: string;
}

async function fetchBaikeImage(keywords: string[]): Promise<BaikeImageResult | null> {
  for (const kw of keywords) {
    const url = new URL('https://baike.baidu.com/api/openapi/BaikeLemmaCardApi');
    url.searchParams.set('scope', '103');
    url.searchParams.set('format', 'json');
    url.searchParams.set('appid', '379020');
    url.searchParams.set('bk_key', kw);
    url.searchParams.set('bk_length', '200');
    try {
      const res = await fetch(url.toString(), {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { image?: string; url?: string; title?: string };
      if (data.image && /^https?:\/\//.test(data.image)) {
        return {
          imageUrl: data.image,
          keyword: data.title || kw,
          lemmaUrl: data.url || 'https://baike.baidu.com',
        };
      }
    } catch {
      continue;
    }
    await sleep(120);
  }
  return null;
}

async function main() {
  const env = parseEnv(process.env);
  if (!env.databaseEnabled) throw new Error('DB_ENABLED 未开启');

  const uploadsDir = resolve(process.cwd(), 'uploads/villages');
  await mkdir(uploadsDir, { recursive: true });

  const pool = createDatabase(env.database);
  try {
    const villages = await rows<RowDataPacket>(
      pool,
      "SELECT * FROM villages WHERE status='active' AND source_type='manual' ORDER BY id",
    );

    let updated = 0;
    let skipped = 0;
    const missed: string[] = [];

    for (const v of villages) {
      const id = Number(v.id);
      const name = String(v.name ?? '');
      if (/^\d+$/.test(name)) continue;
      if (String(v.cover ?? '').trim().length > 0) {
        skipped++;
        continue;
      }

      const keywords = BAIKE_KEYWORDS[name] ?? [name];
      const found = await fetchBaikeImage(keywords);
      if (!found) {
        missed.push(name);
        continue;
      }

      try {
        const imgRes = await fetch(found.imageUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://baike.baidu.com/' },
          signal: AbortSignal.timeout(8000),
        });
        if (!imgRes.ok) {
          missed.push(name);
          continue;
        }
        const buf = Buffer.from(await imgRes.arrayBuffer());
        if (buf.length < 3000) {
          missed.push(name);
          continue;
        }
        const contentType = imgRes.headers.get('content-type') || '';
        const ext = contentType.includes('png')
          ? 'png'
          : contentType.includes('webp')
            ? 'webp'
            : 'jpg';
        const filename = `village-${id}.${ext}`;
        await writeFile(resolve(uploadsDir, filename), buf);
        const publicPath = `/api/uploads/villages/${filename}`;

        await pool.execute('UPDATE villages SET cover=?, gallery=? WHERE id=?', [
          publicPath,
          JSON.stringify([publicPath]),
          id,
        ]);

        const refreshed = (
          await rows<RowDataPacket>(pool, 'SELECT * FROM villages WHERE id=?', [id])
        )[0];
        if (refreshed) {
          const meta = provenanceMetadata(refreshed);
          if (meta) {
            const parsed = provenanceSchema.safeParse({
              ...meta,
              contentHash: undefined,
              reviewHistory: undefined,
            });
            if (parsed.success) {
              const reviewHistory = Array.isArray(meta.reviewHistory) ? meta.reviewHistory : [];
              const nextMeta = {
                ...parsed.data,
                imageType: 'field-photo' as const,
                imageCredit: `公开词条实景配图（${found.keyword}）`,
                imageLicense: '仅限学术项目与非商业演示展示',
                contentHash: contentHash(refreshed),
                ...(reviewHistory.length ? { reviewHistory } : {}),
              };
              await pool.execute('UPDATE villages SET data_provenance=? WHERE id=?', [
                JSON.stringify(nextMeta),
                id,
              ]);
            }
          }
        }
        updated++;
      } catch {
        missed.push(name);
      }
      await sleep(120);
    }

    console.log(
      JSON.stringify(
        {
          updated,
          skipped,
          missedCount: missed.length,
          missed,
        },
        null,
        2,
      ),
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { nationalKeyVillageSeeds } from '../data/nationalKeyVillages.js';
import {
  planVillageImport,
  type ExistingVillageIdentity,
} from '../services/villageImportPlan.js';
import { contentHash, provenanceMetadata } from '../services/provenance.js';
import { geocodeAddressWithTencent } from '../services/mapEnrichment.js';
import { provenanceSchema } from '../validators/provenance.js';

const sleep = (ms: number) => new Promise((resolveFn) => setTimeout(resolveFn, ms));

async function main() {
  const args = new Set(process.argv.slice(2));
  const shouldApply = args.has('--apply');
  const shouldEnrich = args.has('--enrich-geo');
  const shouldActivate = args.has('--activate');

  const env = parseEnv(process.env);
  if (!env.databaseEnabled) {
    throw new Error('DB_ENABLED 未开启，请检查 server/.env');
  }

  const pool = createDatabase(env.database);
  try {
    // 1. 确保 014_village_corrections.sql 已建表
    if (shouldApply) {
      const migrationSql = await readFile(
        resolve(process.cwd(), 'sql/014_village_corrections.sql'),
        'utf8',
      );
      await pool.query(migrationSql);
    }

    // 2. 查重预演
    const names = nationalKeyVillageSeeds.map((s) => s.form.name);
    const addresses = nationalKeyVillageSeeds.map((s) => s.form.address);
    const keys = nationalKeyVillageSeeds.map((s) => s.identityKey);
    const ph = (n: number) => Array(n).fill('?').join(',');
    const existing = await rows<RowDataPacket & ExistingVillageIdentity>(
      pool,
      `SELECT id,name,address,data_provenance FROM villages WHERE name IN (${ph(names.length)}) OR address IN (${ph(addresses.length)}) OR JSON_UNQUOTE(JSON_EXTRACT(data_provenance, '$.identityKey')) IN (${ph(keys.length)})`,
      [...names, ...addresses, ...keys],
    );
    const plan = planVillageImport(nationalKeyVillageSeeds, existing);

    if (!shouldApply) {
      console.log(JSON.stringify({ mode: 'dry-run', counts: plan.counts }, null, 2));
      return;
    }

    // 3. 幂等插入缺失的 31 省重点村
    let added = 0;
    const targetIds: number[] = [];
    for (const item of plan.items) {
      if (item.action === 'skip' && item.existingId) {
        targetIds.push(item.existingId);
        continue;
      }
      if (item.action !== 'insert') continue;
      const seed = nationalKeyVillageSeeds.find((s) => s.identityKey === item.identityKey);
      if (!seed) continue;
      const form = seed.form;
      const [inserted] = await pool.execute<ResultSetHeader>(
        "INSERT INTO villages(name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,'manual')",
        [
          form.name,
          form.subtitle,
          form.address,
          form.introduction,
          form.cover,
          JSON.stringify(form.gallery),
          form.longitude,
          form.latitude,
          form.averageCost,
          form.season,
          form.openingHours,
          shouldActivate ? 'active' : form.status,
        ],
      );
      const created = (
        await rows<RowDataPacket>(pool, 'SELECT * FROM villages WHERE id=?', [inserted.insertId])
      )[0];
      if (created) {
        await pool.execute('UPDATE villages SET data_provenance=? WHERE id=?', [
          JSON.stringify({
            ...seed.provenance,
            contentHash: contentHash(created),
          }),
          inserted.insertId,
        ]);
      }
      targetIds.push(inserted.insertId);
      added++;
    }

    // 4. 可选：调用腾讯位置服务地理编码补全坐标
    let geocoded = 0;
    let geocodeFailed = 0;
    const geocodeErrors: string[] = [];
    if (shouldEnrich) {
      if (!env.tencentMapKey) {
        throw new Error('未配置 TENCENT_MAP_KEY，无法执行腾讯位置服务地理编码');
      }
      const today = new Date().toISOString().slice(0, 10);
      for (const id of targetIds) {
        const row = (
          await rows<RowDataPacket>(pool, 'SELECT * FROM villages WHERE id=?', [id])
        )[0];
        if (!row) continue;
        if (row.longitude !== null && row.latitude !== null) {
          if (shouldActivate && row.status !== 'active') {
            await pool.execute("UPDATE villages SET status='active' WHERE id=?", [id]);
          }
          continue;
        }
        try {
          const geo = await geocodeAddressWithTencent(String(row.address), env.tencentMapKey);
          await pool.execute(
            `UPDATE villages SET longitude=?,latitude=?${shouldActivate ? ",status='active'" : ''} WHERE id=?`,
            [geo.longitude, geo.latitude, id],
          );
          const updated = (
            await rows<RowDataPacket>(pool, 'SELECT * FROM villages WHERE id=?', [id])
          )[0];
          if (updated) {
            const meta = provenanceMetadata(row);
            const rawSources = Array.isArray(meta?.sources) ? [...meta.sources] : [];
            const tencentSource = {
              title: '腾讯位置服务地理编码 WebService API',
              publisher: '腾讯位置服务（Tencent Location Service）',
              url: 'https://lbs.qq.com/service/webService/webServiceGuide/address/Gcoder',
              materialRef: `解析地址：${geo.formattedAddress}（${geo.level}）`,
              publishedOn: null,
              collectedOn: today,
            };
            const idx = rawSources.length < 5 ? rawSources.length : 4;
            rawSources[idx] = tencentSource;
            const evidence = Array.isArray(meta?.fieldEvidence)
              ? meta.fieldEvidence.filter(
                  (e) =>
                    e &&
                    typeof e === 'object' &&
                    (e as { fieldPath?: unknown }).fieldPath !== 'coordinates',
                )
              : [];
            evidence.push({
              fieldPath: 'coordinates',
              verificationStatus: 'verified',
              verifiedOn: today,
              sourceIndexes: [idx],
              reviewStatus: 'pending',
              reviewedOn: null,
              updatedOn: today,
              note: `通过腾讯位置服务地理编码 API 自动补全（${geo.formattedAddress}，${geo.level}）。`,
            });
            const nextProvenance = provenanceSchema.parse({
              ...(meta && typeof meta.identityKey === 'string'
                ? { identityKey: meta.identityKey }
                : {}),
              kind: 'real',
              sources: rawSources,
              verifiedOn: null,
              verificationNote:
                typeof meta?.verificationNote === 'string'
                  ? meta.verificationNote
                  : '来自全国乡村旅游重点村官方名录，坐标由腾讯位置服务地理编码 API 补全。',
              coordinateSystem: 'gcj02',
              coordinateNote: `腾讯位置服务地理编码补全（${geo.formattedAddress}，${geo.level}，${today}）`,
              imageType: typeof meta?.imageType === 'string' ? meta.imageType : 'unknown',
              imageCredit: typeof meta?.imageCredit === 'string' ? meta.imageCredit : '',
              imageLicense: typeof meta?.imageLicense === 'string' ? meta.imageLicense : '',
              priceNote: typeof meta?.priceNote === 'string' ? meta.priceNote : '',
              fieldEvidence: evidence,
            });
            await pool.execute('UPDATE villages SET data_provenance=? WHERE id=?', [
              JSON.stringify({
                ...nextProvenance,
                contentHash: contentHash(updated),
              }),
              id,
            ]);
          }
          geocoded++;
        } catch (error) {
          geocodeFailed++;
          geocodeErrors.push(
            `${String(row.name)}: ${error instanceof Error ? error.message : '未知错误'}`,
          );
        }
        // 遵守腾讯位置服务个人配额 QPS 限制（约 5 次/秒）
        await sleep(260);
      }
    }

    const totalRows = await rows<RowDataPacket>(
      pool,
      "SELECT COUNT(*) AS activeTotal, SUM(CASE WHEN longitude IS NOT NULL AND latitude IS NOT NULL THEN 1 ELSE 0 END) AS withCoords FROM villages WHERE status='active'",
    );

    let taggedCount = 0;
    if (args.has('--sync-tags')) {
      const tagKeywords: Array<[number, RegExp]> = [
        [1, /生态|森林|湿地|竹海|山水|绿道|矿山|峡谷|草原|雪山|瀑布|洱海/],
        [2, /古村|古建|梯田|雪山|土楼|苗寨|水乡|草原|摄影|画卷|林海|大漠/],
        [3, /民宿|慢生活|度假|康养|避暑|农庄|木屋|客栈/],
        [4, /美食|小吃|农家|鱼桑|茶|特色农业/],
        [5, /研学|非遗|亲子|体验|画|协作|田园/],
        [6, /草原|山谷|露营|高山|草甸|森林|峡谷/],
        [7, /采摘|田园|农耕|农业|林盘|果|茶/],
        [8, /水乡|鱼塘|溪|江|湖|河/],
        [9, /花谷|花|赏花|竹海|田园/],
        [10, /古道|徒步|长城|绿道|山脉|峰林|峡谷/],
        [11, /古村|古建|古桥|明清|遗产|宗祠|民俗|非遗|文化/],
        [12, /农耕|梯田|稻田|桑基|牧场|乡村/],
      ];
      const activeVillages = await rows<RowDataPacket>(
        pool,
        "SELECT id, subtitle, introduction FROM villages WHERE status='active'",
      );
      for (const v of activeVillages) {
        const text = `${String(v.subtitle ?? '')} ${String(v.introduction ?? '')}`;
        const existingTags = await rows<RowDataPacket>(
          pool,
          'SELECT tag_id FROM village_tags WHERE village_id=?',
          [v.id],
        );
        if (existingTags.length > 0) continue;
        const matched: number[] = [];
        for (const [tagId, pattern] of tagKeywords) {
          if (pattern.test(text)) matched.push(tagId);
        }
        const finalTags = matched.length ? matched.slice(0, 4) : [1, 11];
        for (const tagId of finalTags) {
          await pool.execute(
            'INSERT IGNORE INTO village_tags(village_id, tag_id) VALUES (?, ?)',
            [v.id, tagId],
          );
        }
        taggedCount++;
      }
    }

    console.log(
      JSON.stringify(
        {
          mode: 'apply',
          added,
          skipped: plan.counts.skipped,
          failed: plan.counts.failed,
          geocoded,
          geocodeFailed,
          geocodeErrors: geocodeErrors.slice(0, 5),
          taggedCount,
          activeVillagesTotal: Number(totalRows[0]?.activeTotal ?? 0),
          activeVillagesWithCoords: Number(totalRows[0]?.withCoords ?? 0),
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

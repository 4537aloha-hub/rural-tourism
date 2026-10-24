import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema } from '../validators/provenance.js';
import { contentHash, publicProvenance } from '../services/provenance.js';

// 第三批仅杨家堂村。此脚本待用户在本机执行，本轮只准备、未执行写入。
// 沿用第二批的事务、查重和来源校验；不更改既有乡村或任何关联资源。
const villages = {
  yangjiatang: {
    name: '杨家堂村', county: '松阳县', town: '三都乡',
    address: '浙江省丽水市松阳县三都乡杨家堂村',
    subtitle: '乡村休闲 · 茶产业',
    introduction: '杨家堂村位于浙江省丽水市松阳县三都乡。丽水市公共资源交易平台发布的乡村旅游厕所改造提升项目公告明确列出三都乡杨家堂村；松阳县政府网站的旅游工作简报记载了到杨家堂村考察茶产业发展和民宿经济培育的情况。本条资料仅归纳上述历史公开信息，不表示项目已经竣工、旅游设施当前开放或商家当前营业。\n资料标签：乡村休闲、茶产业、乡村旅游。',
    verificationNote: '仅复用此前已获取的官方网页搜索返回内容，本轮未联网。三都乡归属由丽水市公共资源交易平台项目公告明确列出，简介中的茶产业和民宿经济培育来自松阳县旅游工作简报。未逐页复核原文、未实地调查或完成管理员审核，保留待核实状态。不依据URL补造文章发布日期，不将工程公告当作竣工或开放证明。不录入未经证实的村史、建筑年代、商家、价格、坐标、生态指标或图片。标签仅存于简介，资源评分沿用既有新增流程的待评价占位，不生成生态评分。',
    sources: [
      {
        publisher: '丽水市公共资源交易平台（招标人：松阳县三都乡人民政府）',
        title: '松阳县传统村落保护利用项目-松阳县第一批乡村旅游厕所改造提升项目（三都乡杨家堂村）',
        url: 'https://dzjy.lssggzy.lishui.gov.cn/lsweb/jyxx/002001/002001003/20251124/4742aedf-3017-43ba-bc08-ff90b3613974.html',
        materialRef: '信息时间：2025-11-24（此前返回内容明确显示）；仅核对松阳县三都乡杨家堂村行政区划，不表示项目已建成',
      },
      {
        publisher: '松阳县人民政府网站（旅游工作简报）',
        title: '松阳县旅游专班（全域旅游、全域康养胜地）工作简报第157期',
        url: 'https://www.songyang.gov.cn/art/2024/5/10/art_1229361262_58998182.html',
        materialRef: '文章发布日期未单独核实；此前官方搜索返回内容记载4月24日赴杨家堂村考察茶产业发展和民宿经济培育；不依据URL推定发布日期',
      },
    ],
  },
} as const;
const digest = (row: RowDataPacket) => createHash('sha256').update(JSON.stringify(row)).digest('hex');

async function main() {
  const key = process.argv[2];
  if (key !== 'yangjiatang') throw new Error('第三批仅支持参数：yangjiatang');
  const village = villages[key];
  const env = parseEnv(process.env);
  if (env.mode === 'production' || !env.databaseEnabled || env.database.host !== '127.0.0.1' ||
    env.database.port !== 3306 || env.database.database !== 'rural_tourism') {
    throw new Error('拒绝执行：目标必须是非生产的本地127.0.0.1:3306/rural_tourism');
  }
  const form = villageFormSchema.parse({
    name: village.name, subtitle: village.subtitle, address: village.address,
    introduction: village.introduction, cover: '', gallery: [],
    longitude: null, latitude: null, averageCost: null,
    season: '', openingHours: '', tagIds: [], status: 'active',
  });
  const provenance = provenanceSchema.parse({
    kind: 'real',
    sources: village.sources.map((source) => ({ ...source, collectedOn: new Date().toISOString().slice(0, 10) })),
    verifiedOn: null,
    verificationNote: village.verificationNote,
    coordinateSystem: 'unknown', coordinateNote: '经纬度未核实，保持NULL。',
    imageType: 'unknown', imageCredit: '', imageLicense: '',
    priceNote: '平均费用、门票及商家消费信息未核实，平均费用保持NULL，不代表免费。',
  });
  const pool = createDatabase(env.database);
  const receipt: Record<string, unknown> = {
    target: '127.0.0.1:3306/rural_tourism', name: village.name,
  };
  const evidenceDir = resolve('..', 'backups');
  await mkdir(evidenceDir, { recursive: true });
  const evidenceFile = resolve(evidenceDir, `7b-batch3-${key}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  let id = 0;
  let inserted = false;
  try {
    const columns = await rows<RowDataPacket>(pool,
      "SELECT COLUMN_NAME AS name, IS_NULLABLE AS nullable, DATA_TYPE AS type FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='villages' AND COLUMN_NAME IN ('longitude','latitude','average_cost','data_provenance')");
    if (columns.length !== 4 || columns.some((column) => column.nullable !== 'YES') ||
      !columns.some((column) => column.name === 'data_provenance' && column.type === 'json')) {
      throw new Error('所需NULL字段或来源JSON字段不符合要求，停止，不执行迁移');
    }
    const before = await rows<RowDataPacket>(pool, 'SELECT * FROM villages ORDER BY id');
    console.log(JSON.stringify({ baseline: before.filter((row) => ['余村','荻港村','深澳村','诸葛村','大竹园村',village.name].includes(String(row.name))).map((row) => ({ id: row.id, name: row.name, address: row.address })) }));
    const baseline = new Map(before.map((row) => [Number(row.id), digest(row)]));
    const connection = await pool.getConnection();
    let locked = false;
    let begun = false;
    let committed = false;
    try {
      await connection.query({ sql: 'SET SESSION innodb_lock_wait_timeout = 5', timeout: 5000 });
      const [lock] = await connection.query<RowDataPacket[]>({
        sql: 'SELECT GET_LOCK(?,3) AS acquired', values: ['rural_tourism_import_zhejiang_batch3'], timeout: 5000,
      });
      if (Number(lock[0]?.acquired) !== 1) throw new Error('第三批导入锁被占用，停止执行');
      locked = true;
      await connection.beginTransaction();
      begun = true;
      const duplicateValues = [`%${village.name.replace(/村$/, '')}%`, `%${village.county}%${village.town}%`];
      const [existing] = await connection.query<RowDataPacket[]>({
        sql: 'SELECT * FROM villages WHERE name LIKE ? AND address LIKE ? FOR UPDATE',
        values: duplicateValues, timeout: 5000,
      });
      if (existing.length > 1) throw new Error('发现同区域多条同名记录，停止执行');
      if (existing.length === 1) {
        id = Number(existing[0]!.id);
      } else {
        // 与余村及现有业务创建流程一致，三个资源评分为待评价占位。
        const [result] = await connection.execute<ResultSetHeader>(
          'INSERT INTO villages(name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,\'manual\')',
          [form.name, form.subtitle, form.address, form.introduction, form.cover,
            JSON.stringify(form.gallery), form.longitude, form.latitude, form.averageCost,
            form.season, form.openingHours, form.status],
        );
        id = result.insertId;
        const [created] = await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id=?', [id]);
        if (!created) throw new Error('事务内回查失败');
        await connection.execute('UPDATE villages SET data_provenance=? WHERE id=?',
          [JSON.stringify({ ...provenance, contentHash: contentHash(created) }), id]);
        const [checked] = await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id=?', [id]);
        const publicSource = checked && publicProvenance(checked);
        if (!checked || checked.name !== form.name || checked.address !== form.address ||
          checked.introduction !== form.introduction || checked.longitude !== null ||
          checked.latitude !== null || checked.average_cost !== null ||
          publicSource?.kind !== 'real' || publicSource.sources.length !== village.sources.length ||
          publicSource.verificationStatus !== 'unverified') throw new Error('事务内字段或来源校验失败');
        inserted = true;
      }
      await connection.commit();
      committed = true;
    } catch (error) {
      if (begun && !committed) await connection.rollback();
      throw error;
    } finally {
      try {
        if (locked) await connection.query('SELECT RELEASE_LOCK(?)', ['rural_tourism_import_zhejiang_batch3']);
      } finally { connection.release(); }
    }
    const after = await rows<RowDataPacket>(pool, 'SELECT * FROM villages ORDER BY id');
    const saved = after.find((row) => Number(row.id) === id);
    if (!saved) throw new Error(`已提交ID=${id}，但提交后回查失败，请停止并人工检查`);
    const changedOriginalIds = before.filter((row) => {
      const current = after.find((item) => Number(item.id) === Number(row.id));
      return !current || digest(current) !== baseline.get(Number(row.id));
    }).map((row) => Number(row.id));
    const duplicateRecords = after.filter((row) => String(row.name).includes(village.name.replace(/村$/, '')) &&
      String(row.address).includes(village.county) && String(row.address).includes(village.town));
    Object.assign(receipt, {
      action: inserted ? 'inserted' : 'existing-no-change', id,
      beforeCount: before.length, afterCount: after.length, addedCount: after.length - before.length,
      changedOriginalIds, duplicateCount: duplicateRecords.length,
      record: { id, name: saved.name, address: saved.address, introduction: saved.introduction,
        longitude: saved.longitude, latitude: saved.latitude, average_cost: saved.average_cost,
        cover: saved.cover, gallery: saved.gallery, provenance: publicProvenance(saved) },
    });
    await writeFile(evidenceFile, JSON.stringify(receipt, null, 2), 'utf8');
    console.log(JSON.stringify({ ...receipt, evidenceFile }, null, 2));
    if (changedOriginalIds.length || after.length - before.length !== (inserted ? 1 : 0) ||
      duplicateRecords.length !== 1) throw new Error(`提交后数据检查异常，ID=${id}，停止，不自动修复`);
  } finally { await pool.end(); }

  // 单村提交后立即验证；API失败保留已提交记录及回执，不自动修复。
  try {
    const response = await fetch(`http://127.0.0.1:3000/api/villages/${id}`, { signal: AbortSignal.timeout(5000) });
    const body = await response.json() as {
      code?: number; data?: { id?: number; name?: string; coordinates?: unknown; averageCost?: unknown;
        provenance?: { kind?: string; sources?: unknown[] }; resourceEvaluation?: unknown;
        environment?: { status?: string; totalScore?: unknown; scores?: Record<string, unknown> } };
    };
    const data = body.data;
    const scores = data?.environment?.scores;
    const passed = response.status === 200 && body.code === 0 && data?.id === id &&
      data.name === village.name && data.coordinates === null && data.averageCost === null &&
      data.provenance?.kind === 'real' && data.provenance.sources?.length === village.sources.length &&
      data.environment?.status === 'insufficient-data' && data.environment.totalScore === null &&
      !!scores && Object.keys(scores).length === 6 && Object.values(scores).every((score) => score === null);
    receipt.api = { url: `http://127.0.0.1:3000/api/villages/${id}`, httpStatus: response.status,
      code: body.code, passed, result: data };
    await writeFile(evidenceFile, JSON.stringify(receipt, null, 2), 'utf8');
    console.log(JSON.stringify({ id, api: receipt.api, evidenceFile }, null, 2));
    if (!passed) throw new Error(`ID=${id}已提交，API内容校验不通过；停止，保留数据`);
  } catch (error) {
    receipt.apiError = error instanceof Error ? error.message : 'API验证未完成';
    await writeFile(evidenceFile, JSON.stringify(receipt, null, 2), 'utf8');
    throw new Error(`ID=${id}已保存；API验证未通过，停止，不继续录入其他乡村`);
  }
}

main().catch((error: unknown) => {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined;
  console.error(code ? `导入停止：${code}` : `导入停止：${error instanceof Error ? error.message : '未知错误'}`);
  process.exitCode = 1;
});

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema } from '../validators/provenance.js';
import { contentHash, publicProvenance } from '../services/provenance.js';

// 仅第二批两个乡村；沿用第一批流程，每次处理一村，不改写既有记录。
const villages = {
  zhuge: {
    name: '诸葛村', county: '兰溪市', town: '诸葛镇',
    address: '浙江省金华市兰溪市诸葛镇诸葛村',
    subtitle: '传统古村 · 古建筑 · 营造技艺',
    introduction: '诸葛村位于浙江省金华市兰溪市诸葛镇。中国非物质文化遗产网介绍了村庄的传统民居与营造技艺，以及围绕钟池形成的村落布局；浙江省社科联2022年公开资料介绍了村内的明清建筑、祠堂和医药文化。村庄的历史建筑、传统营造工艺与聚落空间，是了解浙中古村文化的旅游内容。介绍依据历史公开资料归纳，不表示景区当前开放安排，也不包含实时生态监测结果。\n推荐标签：传统古村、古建筑、营造技艺、历史文化、文化研学。',
    verificationNote: '行政区划及简介依据官方来源整理。已读取中国非物质文化遗产网、浙江省社科联页面正文；诸葛镇归属由官方公共资源文件搜索索引交叉核对。未实地调查，未由管理员审核；待核实状态保留。未将网页日期栏当作文章发布日期，未录入历史建筑数量或当前开放承诺。标签仅存于简介；资源评分沿用既有新增流程待评价占位，不生成生态评分。',
    sources: [
      {
        publisher: '中国艺术研究院·中国非物质文化遗产保护中心（文旅部主管）',
        title: '婺州传统民居营造技艺（诸葛村古村落营造技艺）',
        url: 'https://www.ihchina.cn/project_details/14678.html',
        materialRef: '文章发布日期未标明；2008为项目公布年份；已读取正文，核对浙江兰溪归属、古建筑及钟池布局',
      },
      {
        publisher: '浙江省社会科学界联合会（转载钱江晚报）',
        title: '文化寻根·约会千年古村落⑨ | 兰溪诸葛村：八卦奇村，良医识药',
        url: 'https://www.zjskw.gov.cn/art/2022/3/12/art_1229556968_45584.html',
        materialRef: '发布日期：2022-03-12（正文明确显示）；已读取正文，核对历史建筑和医药文化',
      },
      {
        publisher: '浙江政务公开文件平台（兰溪市诸葛镇诸葛村股份经济合作社项目文件）',
        title: '全国重点文物保护单位诸葛、长乐村民居之诸葛村民居修缮工程（五期）',
        url: 'https://zjjcmspublic.oss-cn-hangzhou-zwynet-d01-a.internet.cloud.zj.gov.cn/jcms_files/jcms1/web3614/site/attach/0/aeddd3dfb6b74dc39817c402e8b7b475.pdf',
        materialRef: '发布日期未确认；官方文件搜索索引明确列出建设地点为兰溪市诸葛镇诸葛村，仅用于行政区划交叉核对',
      },
    ],
  },
  dazhuyuan: {
    name: '大竹园村', county: '安吉县', town: '灵峰街道',
    address: '浙江省湖州市安吉县灵峰街道大竹园村',
    subtitle: '乡村休闲 · 传统文化 · 农文旅融合',
    introduction: '大竹园村位于浙江省湖州市安吉县灵峰街道。安吉县政府办公室2023年政策解读明确列出灵峰街道大竹园村，并介绍其开展全域乡村运营的背景。安吉县政府网站2024年公开报道介绍了当地引入文化业态、利用闲置村屋开展文艺创作和展示、与高校开展传统文化研学合作等实践。村庄的乡村休闲、文化展示与研学是资料中体现的旅游特色。以上为相应年份的公开资料归纳，不将当年的拟建项目表述为已建成，不承诺目前开放状态。\n推荐标签：乡村休闲、传统文化、文艺创作、文化研学、农文旅融合。',
    verificationNote: '行政区划依据安吉县政府办公室政策解读和县政府网站村庄报道的搜索索引交叉核对，确认为安吉县灵峰街道大竹园村；未沿用旧乡镇线索。报道原文直接打开受限，未重复请求；未实地调查或完成管理员审核，保留待核实状态。发布日期由返回内容的时间栏明确显示，不依据URL推断。历史报道中的拟建艺术展集未作为已建项目录入；资源评分沿用既有待评价占位，不生成生态评分。',
    sources: [
      {
        publisher: '安吉县人民政府网站（来源：安吉）',
        title: '文化新地标！安吉这里越来越有看头',
        url: 'https://www.anji.gov.cn/art/2024/12/6/art_1229211475_58932022.html',
        materialRef: '发布日期：2024-12-06（搜索索引时间栏明确显示）；核对灵峰街道归属、文化业态及研学合作',
      },
      {
        publisher: '安吉县政府办公室',
        title: '【文字解读】《关于支持全域乡村运营的若干政策意见（试行）》的政策解读',
        url: 'https://www.anji.gov.cn/art/2023/7/6/art_1229711282_58919048.html',
        materialRef: '发布日期：2023-07-06（搜索索引时间栏明确显示）；明确列出灵峰街道大竹园村，仅取行政区划与运营背景',
      },
    ],
  },
} as const;
const digest = (row: RowDataPacket) => createHash('sha256').update(JSON.stringify(row)).digest('hex');

async function main() {
  const key = process.argv[2];
  if (key !== 'zhuge' && key !== 'dazhuyuan') throw new Error('请指定第二批乡村：zhuge 或 dazhuyuan');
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
  const evidenceFile = resolve(evidenceDir, `7b-batch2-${key}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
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
    console.log(JSON.stringify({ baseline: before.filter((row) => ['余村','荻港村','深澳村',village.name].includes(String(row.name))).map((row) => ({ id: row.id, name: row.name, address: row.address })) }));
    const baseline = new Map(before.map((row) => [Number(row.id), digest(row)]));
    const connection = await pool.getConnection();
    let locked = false;
    let begun = false;
    let committed = false;
    try {
      await connection.query({ sql: 'SET SESSION innodb_lock_wait_timeout = 5', timeout: 5000 });
      const [lock] = await connection.query<RowDataPacket[]>({
        sql: 'SELECT GET_LOCK(?,3) AS acquired', values: ['rural_tourism_import_zhejiang_batch2'], timeout: 5000,
      });
      if (Number(lock[0]?.acquired) !== 1) throw new Error('第二批导入锁被占用，停止执行');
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
        if (locked) await connection.query('SELECT RELEASE_LOCK(?)', ['rural_tourism_import_zhejiang_batch2']);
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

  // 每村提交后立即验证；不通过则退出，不继续第二个乡村。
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

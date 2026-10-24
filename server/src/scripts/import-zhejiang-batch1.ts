import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema } from '../validators/provenance.js';
import { contentHash, publicProvenance } from '../services/provenance.js';

// 仅第一批两个乡村；每次执行一个，复用余村导入的事务和校验方式。
const villages = {
  digang: {
    name: '荻港村', county: '南浔区', town: '和孚镇',
    address: '浙江省湖州市南浔区和孚镇荻港村',
    subtitle: '江南水乡 · 桑基鱼塘 · 鱼桑文化',
    introduction: '荻港村位于浙江省湖州市南浔区和孚镇，是具有水乡风貌的古村。湖州市政府公开资料介绍了当地保存的古建筑与历史遗迹；湖州市文化广电旅游局公开资料介绍了村庄的鱼桑文化、丝竹音乐，以及塘养鱼、埂种桑等相互联系的桑基鱼塘传统生产模式。当地以古村游览、传统农业文化和鱼桑文化研学为旅游特色。上述内容依据历史公开资料归纳，不表示旅游项目当前开放状态或实时生态监测结果。\n推荐标签：江南水乡、古村文化、桑基鱼塘、鱼桑文化、农业文化研学。',
    sources: [
      {
        publisher: '湖州市人民政府网站',
        title: '齐心协力 扎实推进荻港新农村建设 王金根赴南浔区和孚镇荻港村蹲点调研',
        url: 'https://www.huzhou.gov.cn/art/2010/3/31/art_1229213673_54845354.html',
        materialRef: '发布日期未确认；URL含2010年日期线索；依据官方网页搜索索引核对行政区划、古村风貌',
      },
      {
        publisher: '湖州市文化广电旅游局',
        title: '创建东亚文化之都 | 地名里的湖州⑫荻港村：隐于苕溪南岸，续写古村新篇',
        url: 'https://whgdlyj.huzhou.gov.cn/art/2024/3/14/art_1229577600_58812147.html',
        materialRef: '发布日期未确认；URL含2024年日期线索；依据官方网页搜索索引核对鱼桑文化和传统农业特色',
      },
    ],
  },
  shenao: {
    name: '深澳村', county: '桐庐县', town: '江南镇',
    address: '浙江省杭州市桐庐县江南镇深澳村',
    subtitle: '传统古村 · 古建筑 · 古水系',
    introduction: '深澳村位于浙江省杭州市桐庐县江南镇，是江南古村落景区组成村落之一。桐庐县旅游委员会2020年公开介绍该景区保存了明清和民国时期的古建筑，古建筑游览与古水系探访是其文化旅游特色。杭州市政协网的深澳古村相关公开资料也将古建筑和古水系列为村庄文化资源。乡村游览可围绕传统村落风貌、历史建筑和水系文化展开；历史资料中的景区信息不表示当前开放安排。\n推荐标签：传统古村、古建筑、古水系、历史文化、乡村漫游。',
    sources: [
      {
        publisher: '桐庐县旅游委员会（桐庐县人民政府网站）', title: '江南古村落景区',
        url: 'https://www.tonglu.gov.cn/art/2020/7/16/art_1535174_50810366.html',
        materialRef: '发布日期：2020-07-16（搜索索引明确显示）；依据官方网页搜索索引核对江南镇、深澳村、古建筑及古水系',
      },
      {
        publisher: '杭州市政协网（来源：桐庐政协）',
        title: '君山有约 | 江南镇民生议事堂聚焦“百匠赋能”共绘富美新蓝图',
        url: 'https://www.hzzx.gov.cn/zxyw/content/2025-05/06/content_8988022.htm',
        materialRef: '发布日期未确认；URL含2025年日期线索；依据官方网页搜索索引核对深澳古建与古水系文化资源',
      },
    ],
  },
} as const;

const digest = (row: RowDataPacket) => createHash('sha256').update(JSON.stringify(row)).digest('hex');

async function main() {
  const key = process.argv[2];
  if (key !== 'digang' && key !== 'shenao') throw new Error('请指定第一批乡村：digang 或 shenao');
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
    verificationNote: '行政区划和简介依据官方网页搜索返回内容交叉核对。部分原文访问超时或受限，未重复请求；没有完成原文逐页复核、实地调查或管理员审核，保留待核实状态。URL日期仅作线索，未明确显示的发布日期不认定为已核实。推荐标签存于简介，不创建关联资源；旅游资源评分沿用既有新增流程的待评价占位，未生成生态评分。',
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
  const evidenceFile = resolve(evidenceDir, `7b-batch1-${key}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  let id = 0;
  let inserted = false;
  try {
    const before = await rows<RowDataPacket>(pool, 'SELECT * FROM villages ORDER BY id');
    const baseline = new Map(before.map((row) => [Number(row.id), digest(row)]));
    const connection = await pool.getConnection();
    let locked = false;
    let begun = false;
    let committed = false;
    try {
      await connection.query({ sql: 'SET SESSION innodb_lock_wait_timeout = 5', timeout: 5000 });
      const [lock] = await connection.query<RowDataPacket[]>({
        sql: 'SELECT GET_LOCK(?,3) AS acquired', values: ['rural_tourism_import_zhejiang_batch1'], timeout: 5000,
      });
      if (Number(lock[0]?.acquired) !== 1) throw new Error('第一批导入锁被占用，停止执行');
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
          publicSource?.kind !== 'real' || publicSource.sources.length !== 2 ||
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
        if (locked) await connection.query('SELECT RELEASE_LOCK(?)', ['rural_tourism_import_zhejiang_batch1']);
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
      data.provenance?.kind === 'real' && data.provenance.sources?.length === 2 &&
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

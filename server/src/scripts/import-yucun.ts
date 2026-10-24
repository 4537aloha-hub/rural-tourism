import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { villageFormSchema } from '../validators/admin.js';
import { provenanceSchema } from '../validators/provenance.js';
import { contentHash, publicProvenance } from '../services/provenance.js';

// 单次、可重复运行的本地导入；仅写 villages，不修改任何既有记录。
async function main() {
  const env = parseEnv(process.env);
  if (
    env.mode === 'production' || !env.databaseEnabled ||
    env.database.host !== '127.0.0.1' || env.database.port !== 3306 ||
    env.database.database !== 'rural_tourism'
  ) throw new Error('拒绝执行：目标必须是本地 127.0.0.1:3306/rural_tourism，且非生产环境');

  const form = villageFormSchema.parse({
    name: '余村',
    subtitle: '生态旅游 · 绿色发展 · 乡村休闲',
    address: '浙江省湖州市安吉县天荒坪镇余村',
    introduction: '余村位于浙江省湖州市安吉县天荒坪镇，地处天目山北麓。当地曾以矿山开采、水泥生产等产业为主，后通过环境整治、矿山修复和产业转型，逐步发展生态旅游、乡村休闲和研学等业态。\n旅游特色：生态旅游、绿色发展、乡村休闲、生态研学、矿山修复。',
    cover: '', gallery: [], longitude: null, latitude: null, averageCost: null,
    season: '', openingHours: '', tagIds: [], status: 'active',
  });
  const collectedOn = new Date().toISOString().slice(0, 10);
  const provenance = provenanceSchema.parse({
    kind: 'real',
    sources: [
      {
        publisher: '安吉县人民政府', title: '余村村基本情况',
        url: 'https://www.anji.gov.cn/art/2023/12/14/art_1229518645_3953163.html',
        materialRef: '发布日期：2023-12-14；用户提供的官方公开资料', collectedOn,
      },
      {
        publisher: '农业农村部',
        title: '浙江安吉余村：坚持生态全域赋能 全力打造绿色发展示范样板',
        url: 'https://jhs.moa.gov.cn/lsfz/202607/t20260722_6485992.htm',
        materialRef: '发布日期：2026-07-22；用户提供的官方公开资料', collectedOn,
      },
    ],
    verifiedOn: null,
    verificationNote: '依据用户提供的资料及官方链接录入；本轮未联网重新核实、未实地调查，待管理员审核。旅游特色保存在简介中，本轮不新增标签关联或旅游资源。旅游资源评分沿用现有新增流程的待评价占位，不代表实测评分；不生成生态综合评分。',
    coordinateSystem: 'unknown', coordinateNote: '经纬度未核实，保持 NULL。',
    imageType: 'unknown', imageCredit: '', imageLicense: '',
    priceNote: '平均费用、门票及消费信息未核实，平均费用保持 NULL，不代表免费。',
  });
  const pool = createDatabase(env.database);
  let id = 0;
  let inserted = false;
  try {
    const connection = await pool.getConnection();
    let locked = false;
    let committed = false;
    let begun = false;
    try {
      await connection.query({ sql: 'SET SESSION innodb_lock_wait_timeout = 5', timeout: 5000 });
      const [lock] = await connection.query<RowDataPacket[]>({
        sql: 'SELECT GET_LOCK(?, 3) AS acquired', values: ['rural_tourism_import_yucun'], timeout: 5000,
      });
      if (Number(lock[0]?.acquired) !== 1) throw new Error('余村导入锁被占用；停止执行');
      locked = true;
      await connection.beginTransaction();
      begun = true;
      const [existing] = await connection.query<RowDataPacket[]>({
        sql: "SELECT * FROM villages WHERE name LIKE ? AND address LIKE ? FOR UPDATE",
        values: ['%余村%', '%安吉%天荒坪%'], timeout: 5000,
      });
      if (existing.length > 1) throw new Error('发现多条余村记录；停止执行，不修改数据');
      if (existing.length === 1) {
        id = Number(existing[0]!.id);
      } else {
        // 与现有新增业务 SQL 一致：三个旅游资源评分为待评价占位，非生态评分。
        const [result] = await connection.execute<ResultSetHeader>(
          'INSERT INTO villages (name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,\'manual\')',
          [form.name, form.subtitle, form.address, form.introduction, form.cover,
            JSON.stringify(form.gallery), form.longitude, form.latitude, form.averageCost,
            form.season, form.openingHours, form.status],
        );
        id = result.insertId;
        const [created] = await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id = ?', [id]);
        if (!created) throw new Error('插入后未找到记录');
        await connection.execute(
          'UPDATE villages SET data_provenance = ? WHERE id = ?',
          [JSON.stringify({ ...provenance, contentHash: contentHash(created) }), id],
        );
        const [checked] = await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id = ?', [id]);
        if (!checked || checked.longitude !== null || checked.latitude !== null ||
          checked.average_cost !== null || publicProvenance(checked)?.kind !== 'real') {
          throw new Error('事务内 NULL 或来源校验失败');
        }
        inserted = true;
      }
      await connection.commit();
      committed = true;
    } catch (error) {
      if (begun && !committed) await connection.rollback();
      throw error;
    } finally {
      if (locked) await connection.query('SELECT RELEASE_LOCK(?)', ['rural_tourism_import_yucun']);
      connection.release();
    }
    const [saved] = await rows<RowDataPacket>(pool, 'SELECT * FROM villages WHERE id = ?', [id]);
    if (!saved) throw new Error('提交后回查未找到余村');
    console.log(JSON.stringify({
      target: '127.0.0.1:3306/rural_tourism', action: inserted ? 'inserted' : 'existing-no-change',
      id: saved.id, name: saved.name, address: saved.address,
      subtitle: saved.subtitle, introduction: saved.introduction,
      longitude: saved.longitude, latitude: saved.latitude, average_cost: saved.average_cost,
      cover: saved.cover, gallery: saved.gallery, source_type: saved.source_type,
      status: saved.status, data_provenance: publicProvenance(saved),
    }, null, 2));
  } finally {
    await pool.end();
  }

  try {
    const response = await fetch(`http://127.0.0.1:3000/api/villages/${id}`, {
      signal: AbortSignal.timeout(5000),
    });
    const body = await response.json() as Record<string, unknown>;
    console.log(JSON.stringify({ api: `/api/villages/${id}`, httpStatus: response.status, result: body }, null, 2));
  } catch {
    console.log(JSON.stringify({ api: `/api/villages/${id}`, status: '待验证：本地 API 请求未完成；数据库记录已提交' }));
  }
}

main().catch((error: unknown) => {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined;
  console.error(code ? `导入停止：${code}` : `导入停止：${error instanceof Error ? error.message : '未知错误'}`);
  process.exitCode = 1;
});

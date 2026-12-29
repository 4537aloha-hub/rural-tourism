import type { PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { assertRequiredSchema } from '../config/schema.js';
import { createDatabase, rows } from '../config/database.js';
import { parseEnv } from '../config/env.js';
import { contentHash, publicProvenance } from '../services/provenance.js';
import { planVillageImport, type ExistingVillageIdentity } from '../services/villageImportPlan.js';
import { verifiedVillageSeeds } from '../data/verifiedVillages.js';

const identityLock = 'rural_tourism_phase2b_verified_villages';
const loopbackHosts = new Set(['127.0.0.1', '::1', 'localhost']);
const confirmationPrefix = 'INSERT_SIX_VILLAGES_TO_';

function databaseCandidates() {
  const names = verifiedVillageSeeds.map((seed) => seed.form.name);
  const addresses = verifiedVillageSeeds.map((seed) => seed.form.address);
  const keys = verifiedVillageSeeds.map((seed) => seed.identityKey);
  const namePlaceholders = names.map(() => '?').join(',');
  const placeholders = addresses.map(() => '?').join(',');
  const keyPlaceholders = keys.map(() => '?').join(',');
  const sql =
    'SELECT id,name,address,data_provenance FROM villages WHERE name IN (' +
    namePlaceholders +
    ') OR address IN (' +
    placeholders +
    ') OR JSON_UNQUOTE(JSON_EXTRACT(data_provenance, \'$.identityKey\')) IN (' +
    keyPlaceholders +
    ') FOR UPDATE';
  return { sql, values: [...names, ...addresses, ...keys] };
}

async function readExisting(db: PoolConnection) {
  const query = databaseCandidates();
  return rows<RowDataPacket & ExistingVillageIdentity>(
    db,
    query.sql,
    query.values,
  );
}

function isApplyAllowed(env: ReturnType<typeof parseEnv>) {
  const expectedConfirmation = confirmationPrefix + env.database.database;
  if (
    env.mode === 'production' ||
    !env.databaseEnabled ||
    !loopbackHosts.has(env.database.host) ||
    process.env.PHASE2B_IMPORT_CONFIRM !== expectedConfirmation
  )
    throw new Error(
      '拒绝写入：仅允许本机 development/test 数据库，并须显式设置 PHASE2B_IMPORT_CONFIRM=' +
        expectedConfirmation,
    );
}

function printResult(
  mode: 'dry-run' | 'apply',
  databaseChecked: boolean,
  plan: ReturnType<typeof planVillageImport>,
  extra: Record<string, unknown> = {},
) {
  console.log(
    JSON.stringify(
      {
        mode,
        databaseChecked,
        counts: plan.counts,
        items: plan.items.map(({ identityKey, name, address, action, reason, existingId }) => ({
          identityKey,
          name,
          address,
          action,
          reason,
          existingId,
        })),
        ...extra,
      },
      null,
      2,
    ),
  );
}

async function applyImport(connection: PoolConnection) {
  let lockAcquired = false;
  let transactionStarted = false;
  try {
    const lockRows = await rows<RowDataPacket>(
      connection,
      'SELECT GET_LOCK(?,5) AS acquired',
      [identityLock],
    );
    if (Number(lockRows[0]?.acquired) !== 1) throw new Error('导入互斥锁被占用');
    lockAcquired = true;
    await connection.beginTransaction();
    transactionStarted = true;
    const existing = await readExisting(connection);
    const plan = planVillageImport(verifiedVillageSeeds, existing);
    if (plan.counts.failed)
      throw new Error('发现无法自动判定的匹配记录；本次事务回滚，需人工查重');

    let insertedCount = 0;
    for (const item of plan.items) {
      if (item.action !== 'insert') continue;
      const seed = verifiedVillageSeeds.find((entry) => entry.identityKey === item.identityKey);
      if (!seed) throw new Error('导入计划与已校验数据不一致');
      const form = seed.form;
      const [insert] = await connection.execute<ResultSetHeader>(
        'INSERT INTO villages(name,subtitle,address,introduction,cover,gallery,longitude,latitude,average_cost,season,opening_hours,status,tourism_score,transport_score,accommodation_score,source_type) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,0,\'manual\')',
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
          form.status,
        ],
      );
      const created = (
        await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id=?', [
          insert.insertId,
        ])
      )[0];
      if (!created) throw new Error('插入后未找到乡村记录');
      await connection.execute(
        'UPDATE villages SET data_provenance=? WHERE id=?',
        [
          JSON.stringify({
            ...seed.provenance,
            contentHash: contentHash(created),
          }),
          insert.insertId,
        ],
      );
      const checked = (
        await rows<RowDataPacket>(connection, 'SELECT * FROM villages WHERE id=?', [
          insert.insertId,
        ])
      )[0];
      const provenance = checked && publicProvenance(checked);
      if (
        !checked ||
        checked.name !== form.name ||
        checked.address !== form.address ||
        checked.status !== 'disabled' ||
        checked.longitude !== null ||
        checked.latitude !== null ||
        checked.average_cost !== null ||
        checked.cover !== '' ||
        provenance?.identityKey !== seed.identityKey ||
        provenance.verificationStatus !== 'unverified' ||
        provenance.reviewStatus !== 'pending' ||
        provenance.fieldEvidence?.length !== seed.provenance.fieldEvidence?.length
      )
        throw new Error('写入记录校验失败；本次事务回滚');
      insertedCount++;
    }
    await connection.commit();
    transactionStarted = false;
    return {
      ...plan,
      counts: { ...plan.counts, added: insertedCount },
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    if (lockAcquired) await connection.query('SELECT RELEASE_LOCK(?)', [identityLock]);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if ([...args].some((arg) => !['--dry-run', '--check-db', '--apply'].includes(arg)))
    throw new Error('支持 --dry-run、--check-db 或 --apply');
  if (args.has('--apply') && args.has('--dry-run'))
    throw new Error('--apply 与 --dry-run 不能同时使用');
  if (args.has('--apply') && args.has('--check-db'))
    throw new Error('--apply 与 --check-db 不能同时使用');

  const env = parseEnv(process.env);
  const apply = args.has('--apply');
  const checkDb = args.has('--check-db') || apply;
  if (apply) isApplyAllowed(env);

  if (!checkDb) {
    const plan = planVillageImport(verifiedVillageSeeds, []);
    printResult('dry-run', false, plan, {
      note: '静态预演通过；未连接数据库，新增/跳过数量尚未按目标库查重。',
    });
    return;
  }
  if (
    env.mode === 'production' ||
    !env.databaseEnabled ||
    !loopbackHosts.has(env.database.host)
  )
    throw new Error(
      '--check-db/--apply 仅允许 DB_ENABLED=true 且目标为本机非生产数据库；未执行数据库访问。',
    );

  const pool = createDatabase(env.database);
  try {
    await assertRequiredSchema(pool);
    if (!apply) {
      const existing = await rows<RowDataPacket & ExistingVillageIdentity>(
        pool,
        databaseCandidates().sql.replace(/ FOR UPDATE$/, ''),
        databaseCandidates().values,
      );
      const plan = planVillageImport(verifiedVillageSeeds, existing);
      printResult('dry-run', true, plan, {
        note: '只读查重完成；未执行任何写入。',
      });
      return;
    }
    const connection = await pool.getConnection();
    try {
      const result = await applyImport(connection);
      printResult('apply', true, result, {
        note: '事务已提交；仅新增缺失乡村，已存在记录未覆盖。',
      });
    } finally {
      connection.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : '未知错误';
  console.error(
    JSON.stringify(
      {
        mode: process.argv.includes('--apply') ? 'apply' : 'dry-run',
        counts: { added: 0, updated: 0, skipped: 0, failed: 1 },
        error: message,
        databaseWritten: false,
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});

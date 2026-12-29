export const REQUIRED_MIGRATIONS = [
  '001_core.sql',
  '002_preference_coordinates.sql',
  '003_recommendations.sql',
  '004_environment_raw_metadata.sql',
  '005_environment_score_audit.sql',
  '006_resource_scores.sql',
  '007_activities.sql',
  '008_reviews.sql',
  '009_history_trips.sql',
  '010_wechat_identity.sql',
  '011_data_provenance.sql',
  '012_nullable_village_fields.sql',
  '013_recommendation_soft_delete.sql',
] as const;
import type { Pool, RowDataPacket } from 'mysql2/promise';

const provenanceChecks = [
  ['villages', 'chk_village_provenance'],
  ['scenic_spots', 'chk_scenic_provenance'],
  ['homestays', 'chk_homestay_provenance'],
  ['foods', 'chk_food_provenance'],
  ['activities', 'chk_activity_provenance'],
] as const;

// 只读就绪检查：版本记录不能代替011/012字段及约束确实生效。
export async function assertRequiredSchema(database: Pool) {
  const [versions] = await database.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM schema_migrations WHERE version IN (${REQUIRED_MIGRATIONS.map(() => '?').join(',')})`,
    [...REQUIRED_MIGRATIONS],
  );
  if (Number(versions[0]?.total) !== REQUIRED_MIGRATIONS.length)
    throw new Error('Required migrations missing');
  const [columns] = await database.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName,DATA_TYPE AS dataType,
     COLUMN_TYPE AS columnType,IS_NULLABLE AS nullable FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND
     ((TABLE_NAME IN ('villages','scenic_spots','homestays','foods','activities') AND COLUMN_NAME='data_provenance')
      OR (TABLE_NAME='villages' AND COLUMN_NAME IN ('longitude','latitude','average_cost'))
      OR (TABLE_NAME='recommendation_runs' AND COLUMN_NAME IN ('status','deleted_at')))`,
  );
  for (const [table] of provenanceChecks) {
    const field = columns.find(
      (column) => column.tableName === table && column.columnName === 'data_provenance',
    );
    if (!field || field.dataType !== 'json' || field.nullable !== 'YES')
      throw new Error('Required provenance fields missing');
  }
  for (const name of ['longitude', 'latitude', 'average_cost']) {
    const field = columns.find(
      (column) => column.tableName === 'villages' && column.columnName === name,
    );
    if (
      !field ||
      field.nullable !== 'YES' ||
      field.columnType !== (name === 'average_cost' ? 'decimal(9,2)' : 'decimal(10,7)')
    )
      throw new Error('Required nullable village fields missing');
  }
  const runStatus = columns.find(
    (column) => column.tableName === 'recommendation_runs' && column.columnName === 'status',
  );
  const runDeletedAt = columns.find(
    (column) => column.tableName === 'recommendation_runs' && column.columnName === 'deleted_at',
  );
  if (!runStatus || !runDeletedAt || runDeletedAt.nullable !== 'YES')
    throw new Error('Required recommendation soft-delete fields missing');
  const [checks] = await database.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS tableName,CONSTRAINT_NAME AS name,ENFORCED AS enforced
     FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_TYPE='CHECK'
     AND TABLE_NAME IN ('villages','scenic_spots','homestays','foods','activities')`,
  );
  for (const [table, name] of [...provenanceChecks, ['villages', 'chk_coordinates']]) {
    if (
      !checks.some(
        (check) => check.tableName === table && check.name === name && check.enforced === 'YES',
      )
    )
      throw new Error('Required enforced constraints missing');
  }
}

import type { RowDataPacket } from 'mysql2/promise';
import type { ExecuteValues } from 'mysql2';
import { rows, type Executor } from '../config/database.js';
import { environmentSourceFilter } from './evaluation.js';
import {
  summarizeQuality,
  type QualityRow,
  type QualitySnapshot,
} from '../services/dataQuality.js';
import type { DataQualityQuery } from '../validators/dataQuality.js';
import { HttpError } from '../utils/errors.js';

// 数据规模限制与旧7A离线检查一致：超过上限明确报错，不返回截断的“完整统计”。
export async function readDataQuality(
  db: Executor,
  scope: { sql: string; values: ExecuteValues[] },
  query: DataQualityQuery,
) {
  const villages = await rows<RowDataPacket & QualityRow>(
    db,
    `SELECT v.* FROM villages v WHERE ${scope.sql} ORDER BY v.id LIMIT 1001`,
    scope.values,
  );
  if (villages.length > 1000)
    throw new HttpError(503, '授权乡村超过单次质量检查上限，请联系管理员分批检查');
  if (!villages.length) return summarizeQuality([], query);
  const ids = villages.map((item) => item.id),
    placeholders = ids.map(() => '?').join(',');
  const snapshots: QualitySnapshot[] = villages.map((village) => ({ village, resources: [] }));
  const byId = new Map(snapshots.map((item) => [item.village.id, item]));
  for (const [table, kind] of [
    ['scenic_spots', 'scenic-spots'],
    ['homestays', 'homestays'],
    ['foods', 'foods'],
    ['activities', 'activities'],
  ] as const) {
    const resources = await rows<RowDataPacket & QualityRow>(
      db,
      `SELECT r.* FROM ${table} r WHERE r.village_id IN (${placeholders}) ORDER BY r.id LIMIT 10001`,
      ids,
    );
    if (resources.length > 10000)
      throw new HttpError(503, '旅游资源超过单次质量检查上限，请分批检查');
    for (const resource of resources)
      byId.get(Number(resource.village_id))!.resources.push({ ...resource, resourceKind: kind });
  }
  for (const [table, field] of [
    ['environmental_data', 'raw'],
    ['environmental_scores', 'score'],
  ] as const) {
    // 复用生态评价隔离条件：在排序取最新之前排除真实乡村的demo记录。
    const records = await rows<RowDataPacket & QualityRow>(
      db,
      `SELECT latest.* FROM ${table} latest JOIN villages v ON v.id=latest.village_id WHERE v.id IN (${placeholders}) AND latest.id=(SELECT e.id FROM ${table} e WHERE e.village_id=v.id AND ${environmentSourceFilter('e')} ORDER BY e.record_date DESC,e.id DESC LIMIT 1)`,
      ids,
    );
    for (const record of records) byId.get(Number(record.village_id))![field] = record;
  }
  return summarizeQuality(snapshots, query);
}

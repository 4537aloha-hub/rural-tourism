import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { rows, type Executor } from '../config/database.js';
import { ENVIRONMENT_KEYS, RESOURCE_KEYS, METRIC_KEYS } from '../config/evaluation.js';
import type { EnvironmentScore } from '../types/tourism.js';
import type {
  EnvironmentCalculation,
  EnvironmentDetails,
  ResourceEvaluation,
} from '../types/evaluation.js';
import type { ResourceEvaluationInput } from '../validators/evaluation.js';
import { isoDate } from './tourism.js';
import { calculateEnvironmentScores } from '../algorithms/environmentScore.js';
import { metricEvidenceSchema } from '../validators/evaluation.js';
import { environmentLevelExplanation } from '../config/environmentLevels.js';

// 仅补充公开来源字段，不输出原始JSON中的额外字段或改写历史评分。
export async function attachEnvironmentEvidence(
  db: Executor,
  villageId: number,
  scores: EnvironmentScore[],
) {
  const ids = [
    ...new Set(
      scores
        .filter(
          (score) =>
            score.inputMode === 'raw' &&
            Number.isInteger(score.rawDataId) &&
            Number(score.rawDataId) > 0,
        )
        .map((score) => score.rawDataId!),
    ),
  ];
  if (!ids.length) return scores;
  const records = await rows<RowDataPacket>(
    db,
    `SELECT id,raw_metrics,source_type,input_rule_version FROM environmental_data WHERE village_id=? AND id IN (${ids.map(() => '?').join(',')})`,
    [villageId, ...ids],
  );
  for (const score of scores) {
    const raw = records.find(
      (record) =>
        record.id === score.rawDataId &&
        record.source_type === score.sourceType &&
        record.input_rule_version === score.ruleVersion,
    );
    if (!raw) continue;
    let metrics: unknown;
    try {
      metrics = decodeJson(raw.raw_metrics);
    } catch {
      continue;
    }
    if (!metrics || typeof metrics !== 'object') continue;
    score.metricEvidence = {};
    for (const key of METRIC_KEYS) {
      const metric = (metrics as Record<string, unknown>)[key];
      if (!metric || typeof metric !== 'object' || !('evidence' in metric)) continue;
      const parsed = metricEvidenceSchema.safeParse(metric.evidence);
      if (parsed.success) score.metricEvidence[key] = parsed.data;
    }
  }
  return scores;
}

export const decodeJson = <T>(value: unknown): T =>
  typeof value === 'string' ? (JSON.parse(value) as T) : (value as T);
// 仅使用已存在的乡村来源字段；明确的资料类型优先，旧资料回退到source_type。
// 过滤必须先于排序/分页，否则较新的演示评分会遮蔽真实评分。
export const environmentSourceFilter = (scoreAlias: 'e' | 'latest') =>
  `(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v.data_provenance, '$.kind')),
    CASE WHEN v.source_type='demo' THEN 'demo' ELSE 'real' END)='demo'
    OR ${scoreAlias}.source_type<>'demo')`;
export function environmentTotal(storedTotal: unknown, detailsValue: unknown): number | null {
  const details = detailsValue ? decodeJson<EnvironmentDetails>(detailsValue) : null;
  return details
    ? details.unroundedTotal
    : storedTotal === null || storedTotal === undefined
      ? null
      : Number(storedTotal);
}
export function mapEnvironmentRow(row?: RowDataPacket): EnvironmentScore {
  const scores = Object.fromEntries(
    ENVIRONMENT_KEYS.map((key) => [
      key,
      row?.[`${key}_score`] === null || row?.[`${key}_score`] === undefined
        ? null
        : Number(row[`${key}_score`]),
    ]),
  ) as EnvironmentScore['scores'];
  // 旧演示版曾把精确90分算成89.99999999999999，留下“90分/良好”。
  // 仅修正已知演示规则的读取等级；不改写历史记录或用显示舍入决定等级。
  const legacyDemoLevel =
    row?.input_mode === 'legacy' && row.rule_version === 'eco-demo-v1' && row.status === 'complete'
      ? calculateEnvironmentScores(scores).level
      : undefined;
  return {
    id: row?.id,
    levelExplanation: environmentLevelExplanation(row?.rule_version),
    rawDataId: row?.raw_data_id ?? null,
    inputMode: row?.input_mode ?? 'legacy',
    details: row?.scoring_details ? decodeJson<EnvironmentDetails>(row.scoring_details) : null,
    scores,
    totalScore: environmentTotal(row?.total_score, row?.scoring_details),
    level: legacyDemoLevel !== undefined ? legacyDemoLevel : (row?.level ?? null),
    status: row?.status ?? 'insufficient-data',
    missingItems: ENVIRONMENT_KEYS.filter((key) => scores[key] === null),
    sourceType: row?.source_type ?? 'manual',
    source: row?.source ?? '暂无评价记录',
    recordDate: row?.record_date ?? '',
    updatedAt: row ? isoDate(row.updated_at) : '',
    ruleVersion: row?.rule_version ?? 'unavailable',
  };
}
export async function insertEnvironment(
  db: Executor,
  villageId: number,
  actorId: number,
  provenance: { sourceType: 'demo' | 'manual'; source: string; recordDate: string },
  calculation: EnvironmentCalculation,
  rawId: number | null,
) {
  const [insert] = await db.execute<ResultSetHeader>(
    `INSERT INTO environmental_scores(village_id,raw_data_id,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score,total_score,level,status,source_type,source,rule_version,record_date,input_mode,scoring_details,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      villageId,
      rawId,
      ...ENVIRONMENT_KEYS.map((key) => calculation.scores[key]),
      calculation.totalScore,
      calculation.level,
      calculation.status,
      provenance.sourceType,
      provenance.source,
      calculation.ruleVersion,
      provenance.recordDate,
      rawId === null ? 'scores' : 'raw',
      JSON.stringify(calculation.details),
      actorId,
    ],
  );
  const row = (
    await rows<RowDataPacket>(db, 'SELECT * FROM environmental_scores WHERE id=?', [
      insert.insertId,
    ])
  )[0]!;
  return mapEnvironmentRow(row);
}
export async function environmentHistory(
  db: Executor,
  villageId: number,
  query: { page: number; pageSize: number },
) {
  const count = (
    await rows<RowDataPacket>(
      db,
      `SELECT COUNT(*) AS total FROM environmental_scores e JOIN villages v ON v.id=e.village_id
       WHERE e.village_id=? AND ${environmentSourceFilter('e')}`,
      [villageId],
    )
  )[0]!.total;
  const selected = await rows<RowDataPacket>(
    db,
    `SELECT e.* FROM environmental_scores e JOIN villages v ON v.id=e.village_id
     WHERE e.village_id=? AND ${environmentSourceFilter('e')}
     ORDER BY e.record_date DESC,e.id DESC LIMIT ? OFFSET ?`,
    [villageId, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return {
    items: await attachEnvironmentEvidence(db, villageId, selected.map(mapEnvironmentRow)),
    total: Number(count),
    ...query,
  };
}
const resourceColumns = {
  landscape: 'landscape_score',
  culture: 'culture_score',
  activities: 'activities_score',
  accommodation: 'accommodation_score',
  dining: 'dining_score',
  transport: 'transport_score',
  facilities: 'facilities_score',
  visitorRating: 'visitor_rating_score',
} as const;
export async function latestResourceEvaluation(
  db: Executor,
  villageId: number,
): Promise<ResourceEvaluation | null> {
  const row = (
    await rows<RowDataPacket>(
      db,
      'SELECT * FROM tourism_resource_scores WHERE village_id=? ORDER BY record_date DESC,id DESC LIMIT 1',
      [villageId],
    )
  )[0];
  if (!row) return null;
  return {
    id: row.id,
    scores: Object.fromEntries(
      RESOURCE_KEYS.map((key) => [key, Number(row[resourceColumns[key]])]),
    ) as ResourceEvaluation['scores'],
    totalScore: Number(row.total_score),
    weights: decodeJson<ResourceEvaluation['weights']>(row.weights),
    sourceType: row.source_type,
    source: row.source,
    recordDate: row.record_date,
    updatedAt: isoDate(row.created_at),
    ruleVersion: row.rule_version,
  };
}
export async function insertResourceEvaluation(
  db: Executor,
  villageId: number,
  actorId: number,
  input: ResourceEvaluationInput,
  total: number,
  weights: ResourceEvaluation['weights'],
  ruleVersion: string,
) {
  const [insert] = await db.execute<ResultSetHeader>(
    'INSERT INTO tourism_resource_scores(village_id,landscape_score,culture_score,activities_score,accommodation_score,dining_score,transport_score,facilities_score,visitor_rating_score,total_score,weights,rule_version,source_type,source,record_date,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [
      villageId,
      ...RESOURCE_KEYS.map((key) => input.scores[key]),
      total,
      JSON.stringify(weights),
      ruleVersion,
      input.sourceType,
      input.source,
      input.recordDate,
      actorId,
    ],
  );
  return insert.insertId;
}

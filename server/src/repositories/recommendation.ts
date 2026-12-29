import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { rows, transaction, type Executor } from '../config/database.js';
import type {
  EnvironmentKey,
  RecommendationCandidate,
  RecommendationInput,
  RecommendationResponse,
} from '../types/tourism.js';
import { HttpError, notFound } from '../utils/errors.js';
import { isoDate } from './tourism.js';
import { environmentSourceFilter, environmentTotal } from './evaluation.js';
import { resourceScoresPending } from '../config/evaluation.js';
import { nullableNumber, villageCoordinates } from '../utils/villageData.js';
import { visibleVillagePredicate } from './villageVisibility.js';

const decode = <T>(value: unknown): T =>
  typeof value === 'string' ? (JSON.parse(value) as T) : (value as T);
export class RecommendationRepository {
  constructor(
    private pool: Pool,
    private includeDemoData = true,
  ) {}
  async detail(userId: number, id: number) {
    const run = (
      await rows<RowDataPacket>(
        this.pool,
        "SELECT * FROM recommendation_runs WHERE id=? AND user_id=? AND status='active' AND deleted_at IS NULL",
        [id, userId],
      )
    )[0];
    if (!run) throw notFound();
    const results = await rows<RowDataPacket>(
      this.pool,
      `SELECT r.result_snapshot,r.village_snapshot FROM recommendations r
       JOIN villages v ON v.id=r.village_id
       WHERE r.run_id=?${this.includeDemoData ? '' : ` AND ${visibleVillagePredicate('v')}`}
       ORDER BY r.rank_position`,
      [id],
    );
    return {
      id: run.id,
      createdAt: isoDate(run.created_at),
      input: decode<RecommendationInput>(run.input_snapshot),
      meta: decode<RecommendationResponse['meta']>(run.meta_snapshot),
      items: results.map((r) => decode<RecommendationResponse['items'][number]>(r.result_snapshot)),
      villages: results.map((r) =>
        decode<RecommendationResponse['villages'][number]>(r.village_snapshot),
      ),
    };
  }
  async candidates(db: Executor, villageIds?: number[]): Promise<RecommendationCandidate[]> {
    if (villageIds?.length === 0) return [];
    const filter = [
      this.includeDemoData ? '' : ' AND ' + visibleVillagePredicate('v'),
      villageIds ? ' AND v.id IN (' + villageIds.map(() => '?').join(',') + ')' : '',
    ].join('');
    const selected = await rows<RowDataPacket>(
      db,
      `SELECT v.id,v.longitude,v.latitude,v.average_cost,v.tourism_score,v.transport_score,v.accommodation_score,v.source_type,v.updated_at,
      e.total_score,e.scoring_details,e.status AS environment_status,e.source_type AS environment_source_type,e.source,e.updated_at AS environment_updated_at,e.rule_version,
      e.air_score,e.water_score,e.soil_score,e.ecology_score,e.garbage_score,e.agriculture_score,
      EXISTS(SELECT 1 FROM tourism_resource_scores rs WHERE rs.village_id=v.id) AS has_resource_evaluation
      FROM villages v LEFT JOIN environmental_scores e ON e.id=(SELECT latest.id FROM environmental_scores latest
      WHERE latest.village_id=v.id AND ${environmentSourceFilter('latest')}
      ORDER BY latest.record_date DESC,latest.id DESC LIMIT 1)
      WHERE v.status='active'${filter} ORDER BY v.id`,
      villageIds ?? [],
    );
    const tagRows = await rows<RowDataPacket & { village_id: number; tag_id: number }>(
      db,
      `SELECT vt.village_id,vt.tag_id FROM village_tags vt JOIN villages v ON v.id=vt.village_id WHERE v.status='active'${filter} ORDER BY vt.village_id,vt.tag_id`,
      villageIds ?? [],
    );
    const tagMap = new Map<number, number[]>();
    for (const row of tagRows) {
      const list = tagMap.get(row.village_id) ?? [];
      list.push(row.tag_id);
      tagMap.set(row.village_id, list);
    }
    const keys: EnvironmentKey[] = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'];
    return selected.map((row) => ({
      id: row.id,
      resourceScorePending: resourceScoresPending(
        row.source_type,
        [Number(row.tourism_score), Number(row.transport_score), Number(row.accommodation_score)],
        Boolean(row.has_resource_evaluation),
      ),
      tagIds: tagMap.get(row.id) ?? [],
      coordinates: villageCoordinates(row.longitude, row.latitude),
      averageCost: nullableNumber(row.average_cost),
      tourismScore: Number(row.tourism_score),
      transportScore: Number(row.transport_score),
      accommodationScore: Number(row.accommodation_score),
      sourceType: row.source_type,
      updatedAt: isoDate(row.updated_at),
      environment: {
        totalScore: environmentTotal(row.total_score, row.scoring_details),
        status: row.environment_status ?? 'insufficient-data',
        missingItems: keys.filter((key) => row[`${key}_score`] === null),
        sourceType: row.environment_source_type ?? 'manual',
        source: row.source ?? '暂无评价记录',
        updatedAt: row.environment_updated_at ? isoDate(row.environment_updated_at) : '',
        ruleVersion: row.rule_version ?? 'unavailable',
      },
    }));
  }
  async save(
    db: Executor,
    userId: number,
    input: RecommendationInput,
    response: RecommendationResponse,
  ) {
    const user = (
      await rows<RowDataPacket>(db, 'SELECT status FROM users WHERE id=? FOR UPDATE', [userId])
    )[0];
    if (user?.status !== 'active') throw new HttpError(401, '身份已失效');
    const [insert] = await db.execute<ResultSetHeader>(
      'INSERT INTO recommendation_runs(user_id,input_snapshot,meta_snapshot,rule_version) VALUES (?,?,?,?)',
      [userId, JSON.stringify(input), JSON.stringify(response.meta), response.meta.ruleVersion],
    );
    response.meta.runId = insert.insertId;
    await db.execute('UPDATE recommendation_runs SET meta_snapshot=? WHERE id=?', [
      JSON.stringify(response.meta),
      insert.insertId,
    ]);
    const villages = new Map(response.villages.map((village) => [village.id, village]));
    for (let index = 0; index < response.items.length; index++) {
      const item = response.items[index]!;
      await db.execute(
        'INSERT INTO recommendations(run_id,village_id,rank_position,total_score,result_snapshot,village_snapshot) VALUES (?,?,?,?,?,?)',
        [
          insert.insertId,
          item.villageId,
          index + 1,
          item.totalScore,
          JSON.stringify(item),
          JSON.stringify(villages.get(item.villageId)),
        ],
      );
    }
  }
  async history(
    userId: number,
    query: { page: number; pageSize: number },
    db: Executor = this.pool,
  ) {
    const count = (
      await rows<RowDataPacket>(
        db,
        `SELECT COUNT(*) AS total FROM recommendation_runs run WHERE run.user_id=? AND run.status='active' AND run.deleted_at IS NULL${
          this.includeDemoData
            ? ''
            : ` AND EXISTS (SELECT 1 FROM recommendations r JOIN villages v ON v.id=r.village_id WHERE r.run_id=run.id AND ${visibleVillagePredicate('v')})`
        }`,
        [userId],
      )
    )[0]!.total;
    const runs = await rows<RowDataPacket>(
      db,
      `SELECT run.id,run.input_snapshot,run.meta_snapshot,run.created_at FROM recommendation_runs run WHERE run.user_id=? AND run.status='active' AND run.deleted_at IS NULL${
        this.includeDemoData
          ? ''
          : ` AND EXISTS (SELECT 1 FROM recommendations r JOIN villages v ON v.id=r.village_id WHERE r.run_id=run.id AND ${visibleVillagePredicate('v')})`
      } ORDER BY run.created_at DESC,run.id DESC LIMIT ? OFFSET ?`,
      [userId, query.pageSize, (query.page - 1) * query.pageSize],
    );
    const results = runs.length
      ? await rows<RowDataPacket>(
          db,
          `SELECT r.run_id,r.result_snapshot,r.village_snapshot FROM recommendations r JOIN recommendation_runs run ON run.id=r.run_id JOIN villages v ON v.id=r.village_id WHERE run.user_id=? AND run.status='active' AND run.deleted_at IS NULL AND r.run_id IN (${runs.map(() => '?').join(',')})${this.includeDemoData ? '' : ` AND ${visibleVillagePredicate('v')}`} ORDER BY r.run_id,r.rank_position`,
          [userId, ...runs.map((run) => run.id)],
        )
      : [];
    return {
      items: runs.map((run) => ({
        id: run.id,
        createdAt: isoDate(run.created_at),
        input: decode<RecommendationInput>(run.input_snapshot),
        meta: decode<RecommendationResponse['meta']>(run.meta_snapshot),
        items: results
          .filter((row) => row.run_id === run.id)
          .map((row) => decode<RecommendationResponse['items'][number]>(row.result_snapshot)),
        villages: results
          .filter((row) => row.run_id === run.id)
          .map((row) => decode<RecommendationResponse['villages'][number]>(row.village_snapshot)),
      })),
      page: query.page,
      pageSize: query.pageSize,
      total: Number(count),
    };
  }
  async softDeleteOne(userId: number, id: number) {
    return transaction(this.pool, async (db) => {
      const user = (
        await rows<RowDataPacket>(db, 'SELECT status FROM users WHERE id=? FOR UPDATE', [userId])
      )[0];
      if (user?.status !== 'active') throw new HttpError(401, '身份已失效');
      const [result] = await db.execute<ResultSetHeader>(
        "UPDATE recommendation_runs SET status='deleted',deleted_at=CURRENT_TIMESTAMP(3) WHERE id=? AND user_id=? AND status='active' AND deleted_at IS NULL",
        [id, userId],
      );
      if (!result.affectedRows) throw notFound();
      return { deleted: true, deletedCount: result.affectedRows };
    });
  }
  async softDeleteBatch(userId: number, ids?: number[]) {
    return transaction(this.pool, async (db) => {
      const user = (
        await rows<RowDataPacket>(db, 'SELECT status FROM users WHERE id=? FOR UPDATE', [userId])
      )[0];
      if (user?.status !== 'active') throw new HttpError(401, '身份已失效');
      const uniqueIds = ids ? [...new Set(ids)] : [];
      const [result] = uniqueIds.length
        ? await db.execute<ResultSetHeader>(
            `UPDATE recommendation_runs SET status='deleted',deleted_at=CURRENT_TIMESTAMP(3) WHERE user_id=? AND status='active' AND deleted_at IS NULL AND id IN (${uniqueIds.map(() => '?').join(',')})`,
            [userId, ...uniqueIds],
          )
        : await db.execute<ResultSetHeader>(
            "UPDATE recommendation_runs SET status='deleted',deleted_at=CURRENT_TIMESTAMP(3) WHERE user_id=? AND status='active' AND deleted_at IS NULL",
            [userId],
          );
      return { deleted: true, deletedCount: result.affectedRows };
    });
  }
}

import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  calculateEnvironmentScores,
  calculateRawEnvironment,
} from '../algorithms/environmentScore.js';
import { calculateResourceScore } from '../algorithms/resourceScore.js';
import { transaction, rows, type Executor } from '../config/database.js';
import { RAW_RULE_VERSION, RESOURCE_RULE_VERSION, RESOURCE_WEIGHTS } from '../config/evaluation.js';
import {
  decodeJson,
  environmentHistory,
  insertEnvironment,
  insertResourceEvaluation,
  latestResourceEvaluation,
} from '../repositories/evaluation.js';
import type { TourismRepository } from '../repositories/tourism.js';
import type { RawMetrics } from '../types/evaluation.js';
import {
  environmentInputSchema,
  rawMetricsSchema,
  resourceEvaluationSchema,
  type EnvironmentInput,
  type ResourceEvaluationInput,
} from '../validators/evaluation.js';
import { HttpError, notFound } from '../utils/errors.js';
import { assertTrustedEnvironmentInput, type EnvironmentVillage } from './environmentEvidence.js';

export class EvaluationService {
  constructor(private tourism: TourismRepository) {}
  private async scope(db: Executor, actorId: number, villageId: number) {
    await this.tourism.assertScope(actorId, villageId, db, true);
    const village = (
      await rows<RowDataPacket & EnvironmentVillage>(
        db,
        "SELECT id,address,source_type,data_provenance FROM villages WHERE id=? AND status='active' FOR UPDATE",
        [villageId],
      )
    )[0];
    if (!village) throw notFound();
    return village;
  }
  record(actorId: number, villageId: number, value: EnvironmentInput) {
    const input = environmentInputSchema.parse(value);
    return transaction(this.tourism.pool, async (db) => {
      const village = await this.scope(db, actorId, villageId);
      assertTrustedEnvironmentInput(village, input);
      let rawId: number | null = null;
      if (input.mode === 'raw') {
        const [insert] = await db.execute<ResultSetHeader>(
          'INSERT INTO environmental_data(village_id,record_date,raw_metrics,source_type,source,created_by,input_rule_version) VALUES (?,?,?,?,?,?,?)',
          [
            villageId,
            input.recordDate,
            JSON.stringify(input.metrics),
            input.sourceType,
            input.source,
            actorId,
            RAW_RULE_VERSION,
          ],
        );
        rawId = insert.insertId;
      }
      const calculation =
        input.mode === 'raw'
          ? calculateRawEnvironment(input.metrics)
          : calculateEnvironmentScores(input.scores);
      const score = await insertEnvironment(db, villageId, actorId, input, calculation, rawId);
      await this.tourism.audit(db, actorId, 'environment.record', 'environment-score', score.id!);
      return score;
    });
  }
  recalculate(actorId: number, villageId: number, rawId: number) {
    return transaction(this.tourism.pool, async (db) => {
      const village = await this.scope(db, actorId, villageId);
      const raw = (
        await rows<RowDataPacket>(
          db,
          'SELECT * FROM environmental_data WHERE id=? AND village_id=? FOR SHARE',
          [rawId, villageId],
        )
      )[0];
      if (!raw) throw notFound();
      if (
        raw.input_rule_version !== RAW_RULE_VERSION ||
        !['demo', 'manual'].includes(raw.source_type)
      )
        throw new HttpError(400, '该原始记录不属于已支持的项目参考规则');
      const metrics = rawMetricsSchema.parse(decodeJson<RawMetrics>(raw.raw_metrics));
      assertTrustedEnvironmentInput(
        village,
        environmentInputSchema.parse({
          mode: 'raw',
          metrics,
          sourceType: raw.source_type,
          source: raw.source,
          recordDate: raw.record_date,
        }),
      );
      const score = await insertEnvironment(
        db,
        villageId,
        actorId,
        { sourceType: raw.source_type, source: raw.source, recordDate: raw.record_date },
        calculateRawEnvironment(metrics),
        rawId,
      );
      await this.tourism.audit(
        db,
        actorId,
        'environment.recalculate',
        'environment-score',
        score.id!,
      );
      return score;
    });
  }
  history(villageId: number, query: { page: number; pageSize: number }) {
    return transaction(this.tourism.pool, async (db) => {
      await this.tourism.village(villageId, db);
      return environmentHistory(db, villageId, query);
    });
  }
  resource(actorId: number, villageId: number, value: ResourceEvaluationInput) {
    const input = resourceEvaluationSchema.parse(value);
    return transaction(this.tourism.pool, async (db) => {
      await this.scope(db, actorId, villageId);
      const id = await insertResourceEvaluation(
        db,
        villageId,
        actorId,
        input,
        calculateResourceScore(input.scores),
        { ...RESOURCE_WEIGHTS },
        RESOURCE_RULE_VERSION,
      );
      // 回填真正最新的评价，补录过去日期不覆盖当前推荐资料。
      const current = (await latestResourceEvaluation(db, villageId))!;
      await db.execute(
        'UPDATE villages SET tourism_score=?,accommodation_score=?,transport_score=?,source_type=? WHERE id=?',
        [
          current.totalScore,
          current.scores.accommodation,
          current.scores.transport,
          current.sourceType,
          villageId,
        ],
      );
      await this.tourism.audit(db, actorId, 'resource.evaluate', 'resource-score', id);
      return { recordedId: id, current };
    });
  }
}

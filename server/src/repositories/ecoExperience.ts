import type { Pool, RowDataPacket } from 'mysql2/promise';
import { rows, type Executor } from '../config/database.js';
import {
  environmentSourceFilter,
  mapEnvironmentRow,
  attachEnvironmentEvidence,
} from './evaluation.js';
import { publicProvenance } from '../services/provenance.js';
import { notFound } from '../utils/errors.js';
import { visibleVillagePredicate } from './villageVisibility.js';
import { ECO_RESOURCE_SCAN_LIMIT } from '../domain/eco-experience/rules.js';
import type {
  EcoEvaluationInput,
  EcoExperienceInput,
  EcoResourceInput,
  EcoVillageInput,
} from '../domain/eco-experience/types.js';

const resourceTable = {
  'scenic-spots': 'scenic_spots',
  homestays: 'homestays',
  foods: 'foods',
  activities: 'activities',
} as const;

export class EcoExperienceRepository {
  constructor(
    private pool: Pool,
    private includeDemoData = true,
  ) {}

  async load(villageId: number, db: Executor = this.pool): Promise<EcoExperienceInput> {
    if (!this.includeDemoData) {
      const visible = await rows<RowDataPacket>(
        db,
        "SELECT v.id FROM villages v WHERE v.id=? AND v.status='active' AND " +
          visibleVillagePredicate('v'),
        [villageId],
      );
      if (!visible.length) throw notFound();
    }
    const villageRow = (
      await rows<RowDataPacket>(
        db,
        `SELECT v.*,e.id AS evaluation_id,e.raw_data_id,e.air_score,e.water_score,e.soil_score,e.ecology_score,e.garbage_score,e.agriculture_score,e.total_score,e.level,e.status AS score_status,e.source_type AS score_source_type,e.source AS score_source,e.rule_version,e.record_date,e.updated_at AS score_updated_at,e.input_mode,e.scoring_details
         FROM villages v LEFT JOIN environmental_scores e ON e.id=(
           SELECT latest.id FROM environmental_scores latest
           WHERE latest.village_id=v.id AND ${environmentSourceFilter('latest')}
           ORDER BY latest.record_date DESC,latest.id DESC LIMIT 1
         )
         WHERE v.id=? AND v.status='active'`,
        [villageId],
      )
    )[0];
    if (!villageRow) throw notFound();

    const village: EcoVillageInput = {
      id: Number(villageRow.id),
      name: String(villageRow.name),
      address: String(villageRow.address),
      sourceType: villageRow.source_type,
      provenance: publicProvenance(villageRow),
    };

    let evaluation: EcoEvaluationInput | null = null;
    if (villageRow.evaluation_id !== null && villageRow.evaluation_id !== undefined) {
      const mapped = mapEnvironmentRow({
        id: villageRow.evaluation_id,
        raw_data_id: villageRow.raw_data_id,
        air_score: villageRow.air_score,
        water_score: villageRow.water_score,
        soil_score: villageRow.soil_score,
        ecology_score: villageRow.ecology_score,
        garbage_score: villageRow.garbage_score,
        agriculture_score: villageRow.agriculture_score,
        total_score: villageRow.total_score,
        level: villageRow.level,
        status: villageRow.score_status,
        source_type: villageRow.score_source_type,
        source: villageRow.score_source,
        rule_version: villageRow.rule_version,
        record_date: villageRow.record_date,
        updated_at: villageRow.score_updated_at,
        input_mode: villageRow.input_mode,
        scoring_details: villageRow.scoring_details,
      } as unknown as RowDataPacket);
      const withEvidence = await attachEnvironmentEvidence(db, villageId, [mapped]);
      evaluation = {
        id: Number(villageRow.evaluation_id),
        scores: withEvidence[0]!.scores,
        totalScore: withEvidence[0]!.totalScore,
        status: withEvidence[0]!.status,
        missingItems: withEvidence[0]!.missingItems,
        sourceType: withEvidence[0]!.sourceType,
        source: withEvidence[0]!.source,
        recordDate: withEvidence[0]!.recordDate,
        updatedAt: withEvidence[0]!.updatedAt,
        ruleVersion: withEvidence[0]!.ruleVersion,
        inputMode: withEvidence[0]!.inputMode ?? 'legacy',
        metricEvidence: withEvidence[0]!.metricEvidence,
      };
    }

    const resources: EcoResourceInput[] = [];
    let resourcesTruncated = false;
    for (const resourceType of Object.keys(resourceTable) as Array<keyof typeof resourceTable>) {
      const table = resourceTable[resourceType];
      const selected = await rows<RowDataPacket>(
        db,
        `SELECT * FROM ${table} WHERE village_id=? ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,id LIMIT ?`,
        [villageId, ECO_RESOURCE_SCAN_LIMIT + 1],
      );
      if (selected.length > ECO_RESOURCE_SCAN_LIMIT) resourcesTruncated = true;
      for (const row of selected.slice(0, ECO_RESOURCE_SCAN_LIMIT)) {
        resources.push({
          id: Number(row.id),
          resourceType,
          name: String(row.name ?? row.title ?? ''),
          description: String(row.description ?? ''),
          status: row.status,
          ...(resourceType === 'activities'
            ? {
                sourceType: row.source_type,
                startDate: String(row.start_date ?? ''),
                endDate: String(row.end_date ?? ''),
              }
            : {}),
          provenance: publicProvenance(row),
          provenancePresent: row.data_provenance !== null && row.data_provenance !== undefined,
        });
      }
    }

    return { village, evaluation, resources, resourcesTruncated };
  }
}

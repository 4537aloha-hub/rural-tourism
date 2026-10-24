import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateEnvironmentScores,
  calculateRawEnvironment,
  environmentLevel,
  normalizeMetric,
} from '../src/algorithms/environmentScore.js';
import { calculateResourceScore } from '../src/algorithms/resourceScore.js';
import {
  ENVIRONMENT_WEIGHTS,
  METRIC_RULES,
  RAW_RULE_VERSION,
  RESOURCE_WEIGHTS,
} from '../src/config/evaluation.js';
import { environmentInputSchema, resourceEvaluationSchema } from '../src/validators/evaluation.js';
import { environmentTotal, mapEnvironmentRow } from '../src/repositories/evaluation.js';
import type { RawMetrics, ResourceScoreKey } from '../src/types/evaluation.js';
import type { RowDataPacket } from 'mysql2/promise';

const scores = { air: 92, water: 90, soil: 85, ecology: 94, garbage: 82, agriculture: 86 };
const allScores = (value: number) => ({
  air: value,
  water: value,
  soil: value,
  ecology: value,
  garbage: value,
  agriculture: value,
});
const metrics = (): RawMetrics => ({
  pm25: { value: 8, unit: 'µg/m³' },
  sewageTreatmentRate: { value: 90, unit: '%' },
  soilOrganicMatter: { value: 3.4, unit: '%' },
  forestCoverageRate: { value: 94, unit: '%' },
  harmlessWasteTreatmentRate: { value: 82, unit: '%' },
  agriculturalFilmRecoveryRate: { value: 86, unit: '%' },
});
const provenance = {
  recordDate: '2026-09-30',
  sourceType: 'demo' as const,
  source: '明确演示来源',
};
test('ecological weights and every contribution follow the six dimension formula', () => {
  assert.ok(Math.abs(Object.values(ENVIRONMENT_WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const result = calculateEnvironmentScores(scores);
  assert.equal(result.totalScore, 88.45);
  assert.equal(result.level, '良好');
  assert.deepEqual(result.details.contributions, {
    air: 18.4,
    water: 18,
    soil: 12.75,
    ecology: 14.1,
    garbage: 12.3,
    agriculture: 12.9,
  });
});
test('levels use unrounded totals at 0/60/70/80/90/100 boundaries', () => {
  for (const [score, level] of [
    [0, '差'],
    [59.999, '差'],
    [60, '较差'],
    [70, '一般'],
    [80, '良好'],
    [90, '优秀'],
    [100, '优秀'],
  ] as const)
    assert.equal(environmentLevel(score), level);
  const edge = calculateEnvironmentScores({ ...allScores(90), agriculture: 89.999 });
  assert.equal(edge.totalScore, 90);
  assert.equal(edge.level, '良好');
  assert.equal(edge.details.unroundedTotal, 89.99985);
  assert.equal(environmentTotal(edge.totalScore, edge.details), 89.99985);
  assert.equal(calculateEnvironmentScores(allScores(100)).totalScore, 100);
  assert.equal(calculateEnvironmentScores(allScores(0)).totalScore, 0);
});
test('missing and illegal scores remain null without zero filling or weight redistribution', () => {
  const missing = calculateEnvironmentScores({ ...scores, soil: null });
  assert.equal(missing.totalScore, null);
  assert.equal(missing.level, null);
  assert.equal(missing.scores.soil, null);
  assert.deepEqual(missing.missingItems, ['soil']);
  assert.deepEqual(missing.details.weights, ENVIRONMENT_WEIGHTS);
  for (const value of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY]) {
    const illegal = calculateEnvironmentScores({ ...scores, air: value });
    assert.equal(illegal.status, 'insufficient-data');
    assert.equal(illegal.scores.air, null);
    assert.deepEqual(illegal.details.invalidItems, ['air']);
  }
});
test('raw normalization converts explicit units and directions before aggregation', () => {
  const result = calculateRawEnvironment(metrics());
  assert.deepEqual(result.scores, scores);
  assert.equal(result.totalScore, 88.45);
  assert.equal(result.ruleVersion, RAW_RULE_VERSION);
  assert.equal(result.details.metrics!.pm25.direction, 'lower');
  assert.equal(result.details.metrics!.soilOrganicMatter.best, 4);
  assert.ok(result.details.notice.includes('项目参考'));
});
test('normalization clips scores at valid extremes and rejects impossible raw values', () => {
  assert.equal(normalizeMetric(0, 'µg/m³', METRIC_RULES.pm25).score, 100);
  assert.equal(normalizeMetric(100, 'µg/m³', METRIC_RULES.pm25).score, 0);
  assert.equal(normalizeMetric(500, 'µg/m³', METRIC_RULES.pm25).score, 0);
  assert.equal(normalizeMetric(2, '%', METRIC_RULES.soilOrganicMatter).score, 50);
  assert.equal(normalizeMetric(20, '%', METRIC_RULES.soilOrganicMatter).score, 100);
  assert.equal(normalizeMetric(101, '%', METRIC_RULES.forestCoverageRate).state, 'invalid');
  assert.equal(normalizeMetric(-1, 'µg/m³', METRIC_RULES.pm25).state, 'invalid');
  assert.throws(
    () => normalizeMetric(2, '%', { ...METRIC_RULES.soilOrganicMatter, best: 0 }),
    /规则/,
  );
});
test('wrong units and raw missing values invalidate only the corresponding dimension and prevent totals', () => {
  const raw = metrics();
  raw.pm25.unit = 'mg/m³';
  const wrongUnit = calculateRawEnvironment(raw);
  assert.deepEqual(wrongUnit.details.invalidItems, ['air']);
  assert.equal(wrongUnit.totalScore, null);
  raw.pm25 = { value: null, unit: 'µg/m³' };
  const missing = calculateRawEnvironment(raw);
  assert.deepEqual(missing.details.invalidItems, []);
  assert.deepEqual(missing.missingItems, ['air']);
});
test('input dates, units, future records, foreign fields and monitor impersonation are rejected', () => {
  assert.ok(
    environmentInputSchema.safeParse({ ...provenance, mode: 'raw', metrics: metrics() }).success,
  );
  for (const recordDate of ['2026-02-30', '2999-01-01', '2026-2-3'])
    assert.equal(
      environmentInputSchema.safeParse({ ...provenance, recordDate, mode: 'scores', scores })
        .success,
      false,
    );
  assert.equal(
    environmentInputSchema.safeParse({
      ...provenance,
      sourceType: 'monitor',
      mode: 'scores',
      scores,
    }).success,
    false,
  );
  assert.equal(
    environmentInputSchema.safeParse({ ...provenance, mode: 'scores', scores, totalScore: 100 })
      .success,
    false,
  );
  assert.equal(
    environmentInputSchema.safeParse({
      ...provenance,
      mode: 'raw',
      metrics: { ...metrics(), pm25: { value: 8, unit: 'mg/m³' } },
    }).success,
    false,
  );
});
test('legacy scores preserve their values and no-record DTO reports all dimensions missing', () => {
  assert.equal(environmentTotal(88.45, null), 88.45);
  const empty = mapEnvironmentRow();
  assert.equal(empty.totalScore, null);
  assert.equal(empty.status, 'insufficient-data');
  assert.equal(empty.missingItems.length, 6);
});
test('legacy demo level corrects mixed exact-90 floating noise without altering stored rows or other rules', () => {
  const row = {
    id: 8,
    village_id: 8,
    input_mode: 'legacy',
    rule_version: 'eco-demo-v1',
    air_score: 94,
    water_score: 92,
    soil_score: 87,
    ecology_score: 92,
    garbage_score: 84,
    agriculture_score: 89,
    total_score: 90,
    level: '良好',
    status: 'complete',
    source_type: 'demo',
    updated_at: '2026-09-30 00:00:00.000',
  } as unknown as RowDataPacket;
  const before = JSON.stringify(row);
  assert.equal(mapEnvironmentRow(row).level, '优秀');
  assert.equal(mapEnvironmentRow(row).totalScore, 90);
  assert.equal(JSON.stringify(row), before);
  const below = {
    ...row,
    air_score: 90,
    water_score: 90,
    soil_score: 90,
    ecology_score: 90,
    garbage_score: 90,
    agriculture_score: 89.999,
  } as RowDataPacket;
  assert.equal(mapEnvironmentRow(below).totalScore, 90);
  assert.equal(mapEnvironmentRow(below).level, '良好');
  assert.equal(
    mapEnvironmentRow({
      ...row,
      input_mode: 'scores',
      rule_version: 'eco-entered-scores-v1',
    } as RowDataPacket).level,
    '良好',
  );
  assert.equal(
    mapEnvironmentRow({ ...row, rule_version: 'other-historical-rule' } as RowDataPacket).level,
    '良好',
  );
});
test('raw evaluation and rule snapshots do not mutate inputs or shared configuration', () => {
  const raw = metrics(),
    before = JSON.stringify(raw),
    rules = JSON.stringify(METRIC_RULES);
  const result = calculateRawEnvironment(raw);
  result.details.metrics!.pm25.best = 50;
  assert.equal(JSON.stringify(raw), before);
  assert.equal(JSON.stringify(METRIC_RULES), rules);
});
test('eight tourism weights and complete manual scores produce a reproducible resource total', () => {
  assert.ok(Math.abs(Object.values(RESOURCE_WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-12);
  const sample = {
    landscape: 94,
    culture: 86,
    activities: 91,
    accommodation: 88,
    dining: 90,
    transport: 82,
    facilities: 85,
    visitorRating: 92,
  };
  assert.equal(calculateResourceScore(sample), 88.85);
  const uniform = (value: number) =>
    Object.fromEntries(Object.keys(sample).map((key) => [key, value])) as Record<
      ResourceScoreKey,
      number
    >;
  assert.equal(calculateResourceScore(uniform(0)), 0);
  assert.equal(calculateResourceScore(uniform(100)), 100);
  assert.throws(() => calculateResourceScore({ ...sample, dining: -1 }), /分项/);
  assert.equal(
    resourceEvaluationSchema.safeParse({
      ...provenance,
      scores: { ...sample, visitorRating: null },
    }).success,
    false,
  );
});

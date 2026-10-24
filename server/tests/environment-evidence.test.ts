import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool, RowDataPacket } from 'mysql2/promise';
import {
  ENVIRONMENT_KEYS,
  METRIC_KEYS,
  METRIC_RULES,
  RAW_RULE_VERSION,
} from '../src/config/evaluation.js';
import { calculateRawEnvironment } from '../src/algorithms/environmentScore.js';
import { environmentInputSchema } from '../src/validators/evaluation.js';
import type { EnvironmentInput } from '../src/validators/evaluation.js';
import type { MetricEvidence, RawMetrics } from '../src/types/evaluation.js';
import type { TourismRepository } from '../src/repositories/tourism.js';
import {
  assertTrustedEnvironmentInput,
  type EnvironmentVillage,
} from '../src/services/environmentEvidence.js';
import { EvaluationService } from '../src/services/evaluation.js';

// 全部为内存测试材料和仿真连接，不连接MySQL，不代表真实村庄指标。
const village: EnvironmentVillage = {
  id: 11,
  address: '测试省测试市测试县测试镇测试村',
  source_type: 'manual',
  data_provenance: { kind: 'real' },
};
const evidence = (): MetricEvidence => ({
  publisher: '测试机构（仅测试夹具）',
  sourceUrl: 'https://example.invalid/report',
  materialRef: '',
  statisticalYear: 2025,
  observationDate: null,
  spatialScope: 'village',
  areaName: village.address,
  villageId: 11,
  verificationStatus: 'verified',
  verifiedOn: '2026-01-02',
});
function input(traced = true): EnvironmentInput {
  const metrics = Object.fromEntries(
    METRIC_KEYS.map((key) => [
      key,
      {
        value: key === 'soilOrganicMatter' ? 2 : 50,
        unit: METRIC_RULES[key].unit,
        ...(traced ? { evidence: evidence() } : {}),
      },
    ]),
  ) as RawMetrics;
  return environmentInputSchema.parse({
    mode: 'raw',
    sourceType: 'manual',
    source: '测试材料',
    recordDate: '2026-01-03',
    metrics,
  });
}
function rawInput() {
  const result = input();
  if (result.mode !== 'raw') throw new Error('fixture mode');
  return result;
}
function fakeService(
  rawMetrics: unknown = input(false).mode === 'raw'
    ? (input(false) as { metrics: RawMetrics }).metrics
    : {},
) {
  const writes: { sql: string; values: unknown[] }[] = [];
  let rollback = 0;
  let saved: RowDataPacket | undefined;
  const connection = {
    beginTransaction: async () => {},
    commit: async () => {},
    release: () => {},
    rollback: async () => {
      rollback++;
    },
    execute: async (sql: string, values: unknown[] = []) => {
      if (sql.startsWith('SELECT id,address')) return [[village], []];
      if (sql.startsWith('SELECT * FROM environmental_data'))
        return [
          [
            {
              id: 201,
              village_id: 11,
              raw_metrics: JSON.stringify(rawMetrics),
              source_type: 'manual',
              source: '测试材料',
              record_date: '2026-01-03',
              input_rule_version: RAW_RULE_VERSION,
            },
          ],
          [],
        ];
      if (sql.startsWith('INSERT')) {
        writes.push({ sql, values });
        if (sql.startsWith('INSERT INTO environmental_data')) return [{ insertId: 201 }, []];
        saved = {
          id: 301,
          village_id: 11,
          raw_data_id: values[1],
          total_score: values[8],
          level: values[9],
          status: values[10],
          source_type: values[11],
          source: values[12],
          rule_version: values[13],
          record_date: values[14],
          input_mode: values[15],
          scoring_details: values[16],
          updated_at: '2026-01-03',
          ...Object.fromEntries(
            ENVIRONMENT_KEYS.map((key, index) => [`${key}_score`, values[index + 2]]),
          ),
        } as RowDataPacket;
        return [{ insertId: 301 }, []];
      }
      if (sql.startsWith('SELECT * FROM environmental_scores')) return [[saved], []];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
  const pool = { getConnection: async () => connection } as unknown as Pool;
  const tourism = {
    pool,
    assertScope: async () => {},
    audit: async () => {},
  } as unknown as TourismRepository;
  return { service: new EvaluationService(tourism), writes, rollback: () => rollback };
}

test('逐指标证据保存机构、URL或原始材料、时间、村级范围、单位与核实记录', () => {
  const value = rawInput();
  assert.doesNotThrow(() => assertTrustedEnvironmentInput(village, value));
  assert.deepEqual(value.metrics.pm25.evidence, evidence());
  value.metrics.pm25.evidence = { ...evidence(), sourceUrl: '', materialRef: '测试档案编号A' };
  assert.doesNotThrow(() =>
    assertTrustedEnvironmentInput(village, environmentInputSchema.parse(value)),
  );
  for (const patch of [
    { publisher: '' },
    { sourceUrl: '', materialRef: '' },
    { statisticalYear: null, observationDate: null },
    { sourceUrl: 'javascript:alert(1)' },
    { observationDate: '2999-01-01' },
  ]) {
    const changed = rawInput();
    changed.metrics.pm25.evidence = { ...evidence(), ...patch };
    assert.equal(environmentInputSchema.safeParse(changed).success, false);
  }
});

test('县级、乡镇级、异村、范围名称不匹配或未经核实的指标不进入真实评分', () => {
  for (const patch of [
    { spatialScope: 'county' },
    { spatialScope: 'town' },
    { villageId: 12 },
    { areaName: '测试县' },
    { verificationStatus: 'pending' },
    { verificationStatus: 'rejected' },
    { verifiedOn: null },
    { observationDate: '2026-01-04' },
    { verifiedOn: '2024-12-31' },
  ]) {
    const value = rawInput();
    value.metrics.pm25.evidence = { ...evidence(), ...patch } as MetricEvidence;
    assert.throws(
      () => assertTrustedEnvironmentInput(village, environmentInputSchema.parse(value)),
      /村|核实|统计/,
    );
  }
});

test('真实乡村不能用演示来源或直接录入分项分数绕过原始指标证据', () => {
  const raw = input(false);
  assert.throws(() => assertTrustedEnvironmentInput(village, raw), /来源/);
  assert.throws(
    () =>
      assertTrustedEnvironmentInput(
        { ...village, source_type: 'demo' },
        { ...input(), sourceType: 'demo' },
      ),
    /演示/,
  );
  const scores = Object.fromEntries(ENVIRONMENT_KEYS.map((key) => [key, 50]));
  assert.throws(
    () =>
      assertTrustedEnvironmentInput(
        village,
        environmentInputSchema.parse({
          mode: 'scores',
          sourceType: 'manual',
          source: '测试',
          recordDate: '2026-01-03',
          scores,
        }),
      ),
    /原始指标/,
  );
});

test('缺失值保持NULL，演示来源兼容旧请求，已有权重和阈值计算不变', () => {
  const empty = rawInput();
  for (const key of METRIC_KEYS) {
    empty.metrics[key].value = null;
    delete empty.metrics[key].evidence;
  }
  assert.doesNotThrow(() => assertTrustedEnvironmentInput(village, empty));
  assert.equal(calculateRawEnvironment(empty.metrics).totalScore, null);
  const legacy = input(false);
  for (const demo of [
    { ...village, source_type: 'demo', data_provenance: null },
    { ...village, data_provenance: JSON.stringify({ kind: 'demo' }) },
  ])
    assert.doesNotThrow(() =>
      assertTrustedEnvironmentInput(demo, { ...legacy, sourceType: 'demo' }),
    );
  const current = rawInput(),
    old = input(false);
  if (old.mode !== 'raw') throw new Error('fixture mode');
  assert.deepEqual(calculateRawEnvironment(current.metrics), calculateRawEnvironment(old.metrics));
});

test('服务在任何指标写入和计算前拒绝缺失证据，并回滚仿真事务', async () => {
  const fixture = fakeService();
  await assert.rejects(fixture.service.record(1, 11, input(false)), /来源/);
  assert.equal(fixture.writes.length, 0);
  assert.equal(fixture.rollback(), 1);
});

test('通过证据校验后原始JSON保留逐指标溯源，响应仍使用原有评分结构', async () => {
  const fixture = fakeService();
  const result = await fixture.service.record(1, 11, input());
  const stored = JSON.parse(String(fixture.writes[0]!.values[2])) as RawMetrics;
  assert.deepEqual(stored.pm25.evidence, evidence());
  assert.equal(fixture.writes.length, 2);
  assert.equal(result.status, 'complete');
  assert.equal(result.rawDataId, 201);
  assert.equal(result.totalScore, 50);
});

test('重算旧记录同样检查证据，不通过时不会新增评分记录', async () => {
  const fixture = fakeService();
  await assert.rejects(fixture.service.recalculate(1, 11, 201), /来源/);
  assert.equal(fixture.writes.length, 0);
  assert.equal(fixture.rollback(), 1);
  const raw = rawInput();
  const trusted = fakeService(raw.metrics);
  assert.equal((await trusted.service.recalculate(1, 11, 201)).status, 'complete');
  assert.equal(trusted.writes.length, 1);
});

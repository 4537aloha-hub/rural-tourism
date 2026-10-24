import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import type { TourismRepository } from '../src/repositories/tourism.js';
import { EvaluationService } from '../src/services/evaluation.js';
import { calculateRawEnvironment } from '../src/algorithms/environmentScore.js';
import { METRIC_KEYS, METRIC_RULES } from '../src/config/evaluation.js';
import type { RawMetrics } from '../src/types/evaluation.js';
import {
  environmentInputSchema,
  environmentMetricError,
  rawMetricsSchema,
} from '../src/validators/evaluation.js';

// 仅内存夹具，不连接数据库；不代表任何真实乡村观测。
const metrics = (): RawMetrics =>
  Object.fromEntries(
    METRIC_KEYS.map((key) => [key, { value: 1, unit: METRIC_RULES[key].unit }]),
  ) as RawMetrics;
const input = () => ({
  mode: 'raw' as const,
  sourceType: 'demo' as const,
  source: '内存测试演示材料',
  recordDate: '2026-01-01',
  metrics: metrics(),
});

test('六项指标接受合法0、上边界和NULL，保留原始值与缺失语义', () => {
  for (const key of METRIC_KEYS) {
    for (const value of [0, 0.001, METRIC_RULES[key].maximum, null]) {
      const raw = metrics();
      raw[key].value = value;
      const parsed = rawMetricsSchema.parse(raw);
      assert.equal(parsed[key].value, value);
      const result = calculateRawEnvironment(parsed);
      assert.equal(result.details.metrics![key].state, value === null ? 'missing' : 'valid');
      assert.equal(result.status, value === null ? 'insufficient-data' : 'complete');
      if (value === null) assert.equal(result.totalScore, null);
    }
  }
});

test('六项指标拒绝负数、越界、NaN、正负无穷，算法防线不生成总分', () => {
  for (const key of METRIC_KEYS) {
    for (const value of [-0.001, METRIC_RULES[key].maximum + 0.001, NaN, Infinity, -Infinity]) {
      const raw = metrics();
      raw[key].value = value;
      assert.equal(rawMetricsSchema.safeParse(raw).success, false, `${key}: ${value}`);
      const result = calculateRawEnvironment(raw);
      assert.equal(result.totalScore, null);
      assert.equal(result.status, 'insufficient-data');
      assert.equal(result.details.metrics![key].state, 'invalid');
      assert.equal(result.details.metrics![key].score, null);
    }
  }
});

test('百分比超过100拒绝；合法浓度和土壤值可超过评分阈值，原始值不截断', () => {
  for (const key of METRIC_KEYS.filter((key) => METRIC_RULES[key].unit === '%')) {
    const raw = metrics();
    raw[key].value = 100.001;
    assert.equal(rawMetricsSchema.safeParse(raw).success, false);
  }
  const raw = metrics();
  raw.pm25.value = 500;
  raw.soilOrganicMatter.value = 20;
  const parsed = rawMetricsSchema.parse(raw);
  const result = calculateRawEnvironment(parsed);
  assert.equal(parsed.pm25.value, 500);
  assert.equal(parsed.soilOrganicMatter.value, 20);
  assert.equal(result.scores.air, 0);
  assert.equal(result.scores.soil, 100);
  assert.equal(result.status, 'complete');
});

test('不将数字字符串、空串、布尔值、缺失字段转换为0，保留既有精度与单位约束', () => {
  for (const key of METRIC_KEYS) {
    for (const value of ['0', 'NaN', 'Infinity', '', false, undefined, 0.0001]) {
      const raw = metrics();
      const changed = { ...raw, [key]: { ...raw[key], value } };
      assert.equal(rawMetricsSchema.safeParse(changed).success, false);
    }
    const raw = metrics();
    raw[key].unit = '错误单位';
    assert.equal(rawMetricsSchema.safeParse(raw).success, false);
  }
});

test('录入和历史重算的数值错误明确指出指标及规则，其他错误保持原有提示', () => {
  for (const key of METRIC_KEYS) {
    const value = input();
    value.metrics[key].value = -1;
    const parsed = environmentInputSchema.safeParse(value);
    assert.equal(parsed.success, false);
    if (!parsed.success) {
      assert.equal(
        environmentMetricError(parsed.error),
        `metrics.${key}.value: ${METRIC_RULES[key].label}不得小于0 ${METRIC_RULES[key].unit}`,
      );
    }
    const raw = rawMetricsSchema.safeParse(value.metrics);
    if (!raw.success) assert.ok(environmentMetricError(raw.error)?.startsWith(`${key}.value:`));
    for (const invalid of [NaN, Infinity]) {
      value.metrics[key].value = invalid;
      const result = environmentInputSchema.safeParse(value);
      assert.equal(result.success, false);
      if (!result.success) assert.match(environmentMetricError(result.error)!, /有限数值/);
    }
  }
  const unrelated = z.object({ source: z.string() }).safeParse({ source: 1 });
  if (!unrelated.success) assert.equal(environmentMetricError(unrelated.error), undefined);
});

test('服务在获取连接及任何写入之前拒绝非法原始数值，演示输入同样不能越界', () => {
  const service = new EvaluationService({
    pool: { getConnection: () => assert.fail('非法数值不得触发数据库连接') },
  } as unknown as TourismRepository);
  for (const key of METRIC_KEYS) {
    for (const number of [-1, METRIC_RULES[key].maximum + 1, NaN, Infinity]) {
      const value = input();
      value.metrics[key].value = number;
      assert.throws(() => service.record(1, 11, value), z.ZodError);
    }
  }
  assert.equal(environmentInputSchema.safeParse(input()).success, true);
});

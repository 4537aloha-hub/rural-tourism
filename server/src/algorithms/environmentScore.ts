import {
  ENVIRONMENT_KEYS,
  ENVIRONMENT_WEIGHTS,
  METRIC_KEYS,
  METRIC_RULES,
  RAW_RULE_NOTICE,
  RAW_RULE_VERSION,
  SCORE_RULE_NOTICE,
  SCORE_RULE_VERSION,
} from '../config/evaluation.js';
import type { EnvironmentKey } from '../types/tourism.js';
import { ENVIRONMENT_LEVELS } from '../config/environmentLevels.js';
import type {
  EnvironmentCalculation,
  MetricEvaluation,
  MetricKey,
  MetricRule,
  RawMetrics,
} from '../types/evaluation.js';

export const roundScore = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const validScore = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
export function environmentLevel(value: number) {
  const [excellent, good, average, poor, lowest] = ENVIRONMENT_LEVELS;
  return value >= excellent.minimum
    ? excellent.label
    : value >= good.minimum
      ? good.label
      : value >= average.minimum
        ? average.label
        : value >= poor.minimum
          ? poor.label
          : lowest.label;
}
export function calculateEnvironmentScores(
  input: Record<EnvironmentKey, number | null>,
): EnvironmentCalculation {
  const invalidItems = ENVIRONMENT_KEYS.filter(
    (key) => input[key] !== null && !validScore(input[key]),
  );
  const missingItems = ENVIRONMENT_KEYS.filter((key) => !validScore(input[key]));
  const scores = Object.fromEntries(
    ENVIRONMENT_KEYS.map((key) => [key, validScore(input[key]) ? roundScore(input[key]) : null]),
  ) as EnvironmentCalculation['scores'];
  // 去除二进制浮点噪声，等级先于显示/存储舍入计算。
  const unroundedTotal = missingItems.length
    ? null
    : Math.round(
        ENVIRONMENT_KEYS.reduce(
          (sum, key) => sum + Number(input[key]) * ENVIRONMENT_WEIGHTS[key],
          0,
        ) * 1e10,
      ) / 1e10;
  return {
    scores,
    missingItems,
    totalScore: unroundedTotal === null ? null : roundScore(unroundedTotal),
    level: unroundedTotal === null ? null : environmentLevel(unroundedTotal),
    status: missingItems.length ? 'insufficient-data' : 'complete',
    ruleVersion: SCORE_RULE_VERSION,
    details: {
      unroundedTotal,
      weights: { ...ENVIRONMENT_WEIGHTS },
      invalidItems,
      contributions: Object.fromEntries(
        ENVIRONMENT_KEYS.map((key) => [
          key,
          validScore(input[key]) ? roundScore(Number(input[key]) * ENVIRONMENT_WEIGHTS[key]) : null,
        ]),
      ) as Record<EnvironmentKey, number | null>,
      notice: SCORE_RULE_NOTICE,
    },
  };
}
export function normalizeMetric(
  value: number | null,
  unit: string,
  rule: MetricRule,
): MetricEvaluation {
  if (
    !Number.isFinite(rule.best) ||
    !Number.isFinite(rule.worst) ||
    !Number.isFinite(rule.minimum) ||
    !Number.isFinite(rule.maximum) ||
    rule.minimum > rule.maximum ||
    rule.best < rule.minimum ||
    rule.best > rule.maximum ||
    rule.worst < rule.minimum ||
    rule.worst > rule.maximum ||
    (rule.direction === 'higher' ? rule.best <= rule.worst : rule.best >= rule.worst)
  )
    throw new Error('无效归一化规则');
  const invalid =
    unit !== rule.unit ||
    (value !== null &&
      (typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < rule.minimum ||
        value > rule.maximum));
  const score =
    value === null || invalid
      ? null
      : Math.max(0, Math.min(100, ((value - rule.worst) / (rule.best - rule.worst)) * 100));
  return {
    ...rule,
    value: value === null || !Number.isFinite(value) ? null : value,
    score,
    state: invalid ? 'invalid' : value === null ? 'missing' : 'valid',
  };
}
export function calculateRawEnvironment(metrics: RawMetrics): EnvironmentCalculation {
  const evaluated = Object.fromEntries(
    METRIC_KEYS.map((key) => [
      key,
      normalizeMetric(metrics[key]?.value ?? null, metrics[key]?.unit ?? '', METRIC_RULES[key]),
    ]),
  ) as Record<MetricKey, MetricEvaluation>;
  const scores = Object.fromEntries(
    METRIC_KEYS.map((key) => [METRIC_RULES[key].dimension, evaluated[key].score]),
  ) as Record<EnvironmentKey, number | null>;
  const result = calculateEnvironmentScores(scores);
  result.ruleVersion = RAW_RULE_VERSION;
  result.details.notice = RAW_RULE_NOTICE;
  result.details.metrics = evaluated;
  result.details.invalidItems = METRIC_KEYS.filter((key) => evaluated[key].state === 'invalid').map(
    (key) => METRIC_RULES[key].dimension,
  );
  return result;
}

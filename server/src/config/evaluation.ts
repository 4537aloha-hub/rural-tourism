import type { EnvironmentKey } from '../types/tourism.js';
import type { MetricKey, MetricRule, ResourceScoreKey } from '../types/evaluation.js';

export const ENVIRONMENT_WEIGHTS: Readonly<Record<EnvironmentKey, number>> = Object.freeze({
  air: 0.2,
  water: 0.2,
  soil: 0.15,
  ecology: 0.15,
  garbage: 0.15,
  agriculture: 0.15,
});
export const ENVIRONMENT_KEYS = Object.keys(ENVIRONMENT_WEIGHTS) as EnvironmentKey[];
export const RAW_RULE_VERSION = 'eco-project-raw-v1';
export const SCORE_RULE_VERSION = 'eco-entered-scores-v1';
export const RAW_RULE_NOTICE =
  '项目参考阈值，仅供旅游评价试算，不代表国家环境质量标准或真实监测认证。';
export const SCORE_RULE_NOTICE =
  '人工录入的 0～100 分项评价，不等同原始环境测量值；演示来源不代表真实环境。';
// 每个一级项采用一个明确的 MVP 指标；不是法规或完整监测指标体系。
export const METRIC_RULES: Readonly<Record<MetricKey, Readonly<MetricRule>>> = Object.freeze({
  pm25: Object.freeze({
    dimension: 'air',
    label: 'PM2.5',
    unit: 'µg/m³',
    direction: 'lower',
    best: 0,
    worst: 100,
    minimum: 0,
    maximum: 10000,
  }),
  sewageTreatmentRate: Object.freeze({
    dimension: 'water',
    label: '污水处理率',
    unit: '%',
    direction: 'higher',
    best: 100,
    worst: 0,
    minimum: 0,
    maximum: 100,
  }),
  soilOrganicMatter: Object.freeze({
    dimension: 'soil',
    label: '土壤有机质质量分数',
    unit: '%',
    direction: 'higher',
    best: 4,
    worst: 0,
    minimum: 0,
    maximum: 100,
  }),
  forestCoverageRate: Object.freeze({
    dimension: 'ecology',
    label: '森林覆盖率',
    unit: '%',
    direction: 'higher',
    best: 100,
    worst: 0,
    minimum: 0,
    maximum: 100,
  }),
  harmlessWasteTreatmentRate: Object.freeze({
    dimension: 'garbage',
    label: '垃圾无害化处理率',
    unit: '%',
    direction: 'higher',
    best: 100,
    worst: 0,
    minimum: 0,
    maximum: 100,
  }),
  agriculturalFilmRecoveryRate: Object.freeze({
    dimension: 'agriculture',
    label: '农膜回收率',
    unit: '%',
    direction: 'higher',
    best: 100,
    worst: 0,
    minimum: 0,
    maximum: 100,
  }),
});
export const METRIC_KEYS = Object.keys(METRIC_RULES) as MetricKey[];
export const RESOURCE_RULE_VERSION = 'tourism-entered-scores-v1';
export const RESOURCE_WEIGHTS: Readonly<Record<ResourceScoreKey, number>> = Object.freeze({
  landscape: 0.2,
  culture: 0.15,
  activities: 0.15,
  accommodation: 0.15,
  dining: 0.1,
  transport: 0.1,
  facilities: 0.1,
  visitorRating: 0.05,
});
export const RESOURCE_KEYS = Object.keys(RESOURCE_WEIGHTS) as ResourceScoreKey[];

// 新建乡村的非空 SQL 分数字段暂存 0；人工来源、三项都为 0 且没有评价记录时为待录入。
// 已保存的合法零分和旧演示资料保持有效，不改写旧迁移。
export const resourceScoresPending = (
  sourceType: string,
  scores: readonly number[],
  hasEvaluation: boolean,
) => sourceType === 'manual' && scores.every((value) => value === 0) && !hasEvaluation;

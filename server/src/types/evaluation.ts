import type { EnvironmentKey, EnvironmentScore } from './tourism.js';

export type MetricKey =
  | 'pm25'
  | 'sewageTreatmentRate'
  | 'soilOrganicMatter'
  | 'forestCoverageRate'
  | 'harmlessWasteTreatmentRate'
  | 'agriculturalFilmRecoveryRate';
export interface MetricRule {
  dimension: EnvironmentKey;
  label: string;
  unit: string;
  direction: 'higher' | 'lower';
  best: number;
  worst: number;
  minimum: number;
  maximum: number;
}
export interface MetricEvidence {
  publisher: string;
  sourceUrl: string;
  materialRef: string;
  statisticalYear: number | null;
  observationDate: string | null;
  spatialScope: 'village' | 'town' | 'county' | 'other' | 'unknown';
  areaName: string;
  villageId: number | null;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verifiedOn: string | null;
}
export type RawMetrics = Record<
  MetricKey,
  { value: number | null; unit: string; evidence?: MetricEvidence }
>;
export interface MetricEvaluation extends MetricRule {
  value: number | null;
  score: number | null;
  state: 'valid' | 'missing' | 'invalid';
}
export interface EnvironmentDetails {
  unroundedTotal: number | null;
  weights: Record<EnvironmentKey, number>;
  contributions: Record<EnvironmentKey, number | null>;
  invalidItems: EnvironmentKey[];
  metrics?: Record<MetricKey, MetricEvaluation>;
  notice: string;
}
export type EnvironmentCalculation = Pick<
  EnvironmentScore,
  'scores' | 'totalScore' | 'level' | 'status' | 'missingItems'
> & { details: EnvironmentDetails; ruleVersion: string };
export type ResourceScoreKey =
  | 'landscape'
  | 'culture'
  | 'activities'
  | 'accommodation'
  | 'dining'
  | 'transport'
  | 'facilities'
  | 'visitorRating';
export interface ResourceEvaluation {
  id: number;
  scores: Record<ResourceScoreKey, number>;
  totalScore: number;
  sourceType: 'demo' | 'manual';
  source: string;
  recordDate: string;
  updatedAt: string;
  ruleVersion: string;
  weights: Record<ResourceScoreKey, number>;
}

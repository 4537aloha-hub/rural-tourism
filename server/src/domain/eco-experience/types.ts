import type { MetricEvidence } from '../../types/evaluation.js';
import type { EnvironmentKey } from '../../types/tourism.js';
import type { PublicProvenance } from '../../validators/provenance.js';

export type EcoEvidenceStatus =
  | 'verified'
  | 'demo'
  | 'source-missing'
  | 'unverified'
  | 'needs-reverification';

export type EcoEvaluationStatus =
  | 'missing-evaluation'
  | 'insufficient-data'
  | 'invalid-date'
  | 'stale'
  | 'unsupported-version'
  | 'unverified-source'
  | 'no-strengths'
  | 'ready'
  | 'demo';

export interface EcoEvaluationInput {
  id: number | null;
  scores: Record<EnvironmentKey, number | null>;
  totalScore: number | null;
  status: 'complete' | 'insufficient-data';
  missingItems: EnvironmentKey[];
  sourceType: 'demo' | 'manual' | 'monitor';
  source: string;
  recordDate: string;
  updatedAt: string;
  ruleVersion: string;
  inputMode: 'legacy' | 'raw' | 'scores';
  metricEvidence?: Partial<Record<string, MetricEvidence>>;
}

export interface EcoVillageInput {
  id: number;
  name: string;
  address: string;
  sourceType: 'demo' | 'manual' | 'monitor';
  provenance: PublicProvenance | null;
}

export interface EcoStrength {
  dimension: EnvironmentKey;
  label: string;
  score: number;
  leadOverOtherDimensions: number;
}

export interface EcoResourceInput {
  id: number;
  resourceType: 'scenic-spots' | 'homestays' | 'foods' | 'activities';
  name: string;
  description: string;
  status: 'active' | 'disabled';
  sourceType?: 'demo' | 'manual';
  startDate?: string;
  endDate?: string;
  provenance: PublicProvenance | null;
  provenancePresent: boolean;
  // 暂无数据库字段可提供此核验结果，缺省值必须按未核验处理。
  accessSafetyVerified?: boolean;
}

export interface PublicEcoDataSource {
  status: EcoEvidenceStatus;
  sources: Array<{ title: string; publisher: string; collectedOn: string }>;
  reviewStatus: 'pending' | 'approved' | 'rejected' | null;
}

export interface EcoExperienceRecommendation {
  experienceType: { id: string; name: string };
  resourceId: number;
  resourceType: EcoResourceInput['resourceType'];
  resourceName: string;
  relatedDimensions: EcoStrength[];
  recommendationReason: string;
  evidenceStatus: EcoEvidenceStatus;
  dataSource: PublicEcoDataSource;
  availability: 'active';
  ranking: {
    matchRankScore: number;
    factors: {
      dimensionScore: number;
      dimensionLead: number;
      resourceTextMatch: number;
      evaluationEvidence: number;
      resourceEvidence: number;
    };
  };
}

export interface EcoResourceEvidenceSummary {
  active: number;
  unavailable: number;
  verified: number;
  demo: number;
  unverified: number;
  missingSource: number;
  needsReverification: number;
  truncated: boolean;
}

export interface EcoExperienceResponse {
  villageId: number;
  /** 服务端演示开关状态；false 时演示信号不会用于展示或个性化重排。 */
  demoModeEnabled?: boolean;
  evaluationStatus: EcoEvaluationStatus;
  isDemo: boolean;
  evaluation: {
    id: number | null;
    recordDate: string | null;
    updatedAt: string | null;
    sourceType: EcoEvaluationInput['sourceType'] | null;
    source: string | null;
    ruleVersion: string | null;
    evidenceStatus: EcoEvidenceStatus;
  };
  strengths: EcoStrength[];
  recommendations: EcoExperienceRecommendation[];
  resourceEvidenceSummary: EcoResourceEvidenceSummary;
  generatedAt: string;
}

export interface EcoExperienceInput {
  village: EcoVillageInput;
  evaluation: EcoEvaluationInput | null;
  resources: EcoResourceInput[];
  resourcesTruncated: boolean;
}

import type {
  EnvironmentDetails,
  ResourceEvaluation,
  MetricKey,
  MetricEvidence,
} from './evaluation.js';
import type { PublicProvenance } from '../validators/provenance.js';
export type Role = 'tourist' | 'village_admin' | 'system_admin';
export interface User {
  id: number;
  nickname: string;
  avatar: string;
  role: Role;
  authMode: 'demo' | 'password' | 'wechat';
}
export type EnvironmentKey = 'air' | 'water' | 'soil' | 'ecology' | 'garbage' | 'agriculture';
export type FocusKey = 'tourism' | 'environment' | 'transport' | 'accommodation' | 'price';
export type ScoreKey = 'preference' | FocusKey;
export type SortMode = 'recommended' | 'distance' | 'environment' | 'tourism' | 'price';
export interface Preferences {
  tagIds: number[];
  budgetMin: number | null;
  budgetMax: number | null;
  budgetMode: 'strict' | 'soft';
  distanceLimitKm: number | null;
  origin: { longitude: number; latitude: number } | null;
  weightMode: 'default' | 'custom';
  focusWeights: Record<FocusKey, number>;
}
export interface EnvironmentScore {
  levelExplanation?: string;
  metricEvidence?: Partial<Record<MetricKey, MetricEvidence>>;
  id?: number;
  rawDataId?: number | null;
  inputMode?: 'legacy' | 'raw' | 'scores';
  details?: EnvironmentDetails | null;
  scores: Record<EnvironmentKey, number | null>;
  totalScore: number | null;
  level: string | null;
  status: 'complete' | 'insufficient-data';
  missingItems: EnvironmentKey[];
  sourceType: 'demo' | 'manual' | 'monitor';
  source: string;
  recordDate: string;
  updatedAt: string;
  ruleVersion: string;
}
export interface Resource {
  provenance?: PublicProvenance | null;
  id?: number;
  name: string;
  description: string;
  price: number;
  unit: string;
}
export interface Village {
  sourceType?: 'demo' | 'manual' | 'monitor';
  provenance?: PublicProvenance | null;
  id: number;
  name: string;
  subtitle: string;
  address: string;
  introduction: string;
  cover: string;
  gallery: string[];
  tagIds: number[];
  coordinates: { longitude: number; latitude: number } | null;
  averageCost: number | null;
  /** True when legacy NOT NULL score columns contain only the unreviewed zero placeholder. */
  resourceScorePending?: boolean;
  tourismScore: number;
  transportScore: number;
  accommodationScore: number;
  season: string;
  openingHours: string;
  environment: EnvironmentScore;
  resourceEvaluation?: ResourceEvaluation | null;
  scenicSpots: Resource[];
  homestays: Resource[];
  foods: Resource[];
}
export interface RecommendationCandidate {
  resourceScorePending?: boolean;
  id: number;
  tagIds: number[];
  coordinates: Village['coordinates'];
  averageCost: number | null;
  tourismScore: number;
  transportScore: number;
  accommodationScore: number;
  sourceType: EnvironmentScore['sourceType'];
  updatedAt: string;
  environment: Pick<
    EnvironmentScore,
    'totalScore' | 'status' | 'missingItems' | 'sourceType' | 'source' | 'updatedAt' | 'ruleVersion'
  >;
}
export interface Recommendation {
  villageId: number;
  totalScore: number;
  scoreBreakdown: Record<ScoreKey, { score: number; weight: number; contribution: number }>;
  matchedTags: string[];
  reasons: string[];
  distanceKm: number | null;
  ecoExperienceMatch?: {
    matchedInterests: string[];
    experienceTypes: Array<{
      id: string;
      name: string;
      resourceName: string;
      evidenceStatus: 'verified' | 'demo';
    }>;
    isDemo: boolean;
    evidenceStatus: 'verified' | 'demo';
    reason: string;
  };
  scoreSources: {
    village: { sourceType: EnvironmentScore['sourceType']; updatedAt: string };
    environment: {
      sourceType: EnvironmentScore['sourceType'];
      source: string;
      updatedAt: string;
      ruleVersion: string;
    };
  };
}
export interface RecommendationResponse {
  items: Recommendation[];
  villages: Village[];
  meta: {
    effectiveWeights: Record<ScoreKey, number>;
    weightMode: Preferences['weightMode'];
    ruleVersion: string;
    excludedInsufficientData: number;
    excludedInsufficientResources: number;
    excludedInvalidData: number;
    filteredBudget: number;
    filteredDistance: number;
    totalCandidates: number;
    totalEligible: number;
    returnedCount: number;
    limit: number;
    runId: number | null;
    ecoPreferenceRerank?: {
      ruleVersion: string;
      applied: boolean;
      maximumPositionBoost: number;
      affectedVillageCount: number;
    };
  };
}
export interface RecommendationInput {
  preferences: Preferences;
  sort: SortMode;
  limit: number;
}
export const defaultPreferences = (): Preferences => ({
  tagIds: [],
  budgetMin: null,
  budgetMax: null,
  budgetMode: 'strict',
  distanceLimitKm: null,
  origin: null,
  weightMode: 'default',
  focusWeights: { environment: 4, tourism: 5, accommodation: 1, transport: 2, price: 2 },
});

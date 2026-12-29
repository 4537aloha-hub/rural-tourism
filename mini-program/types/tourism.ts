export type EnvironmentKey = 'air' | 'water' | 'soil' | 'ecology' | 'garbage' | 'agriculture';
export type FocusKey = 'tourism' | 'environment' | 'transport' | 'accommodation' | 'price';
export type ScoreKey = 'preference' | FocusKey;
export type SortMode = 'recommended' | 'distance' | 'environment' | 'tourism' | 'price';
export interface Coordinates {
	longitude: number;
	latitude: number;
}
export interface Preferences {
	tagIds: number[];
	budgetMin: number | null;
	budgetMax: number | null;
	budgetMode: 'strict' | 'soft';
	distanceLimitKm: number | null;
	origin: Coordinates | null;
	weightMode: 'default' | 'custom';
	focusWeights: Record<FocusKey, number>;
}
export interface EnvironmentScore {
	levelExplanation?: string;
	metricEvidence?: Partial<Record<string, MetricEvidence>>;
	id?: number;
	rawDataId?: number | null;
	inputMode?: 'legacy' | 'raw' | 'scores';
	details?: {
		unroundedTotal: number | null;
		weights: Record<EnvironmentKey, number>;
		contributions: Record<EnvironmentKey, number | null>;
		invalidItems: EnvironmentKey[];
		notice: string;
		metrics?: Record<
			string,
			{
				label: string;
				dimension: EnvironmentKey;
				unit: string;
				value: number | null;
				score: number | null;
				best: number;
				worst: number;
				direction: 'higher' | 'lower';
				state: 'valid' | 'missing' | 'invalid';
			}
		>;
	} | null;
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
export interface Resource {
	provenance?: Provenance | null;
	id?: number;
	name: string;
	description: string;
	price: number;
	unit: string;
}
export interface Village {
	sourceType?: 'demo' | 'manual' | 'monitor';
	provenance?: Provenance | null;
	id: number;
	name: string;
	subtitle: string;
	address: string;
	introduction: string;
	cover: string;
	gallery: string[];
	tagIds: number[];
	coordinates: Coordinates | null;
	averageCost: number | null;
	resourceScorePending?: boolean;
	tourismScore: number;
	transportScore: number;
	accommodationScore: number;
	season: string;
	openingHours: string;
	environment: EnvironmentScore;
	resourceEvaluation?: {
		id: number;
		scores: Record<
			| 'landscape'
			| 'culture'
			| 'activities'
			| 'accommodation'
			| 'dining'
			| 'transport'
			| 'facilities'
			| 'visitorRating',
			number
		>;
		weights: Record<
			| 'landscape'
			| 'culture'
			| 'activities'
			| 'accommodation'
			| 'dining'
			| 'transport'
			| 'facilities'
			| 'visitorRating',
			number
		>;
		totalScore: number;
		sourceType: 'demo' | 'manual';
		source: string;
		recordDate: string;
		updatedAt: string;
		ruleVersion: string;
	} | null;
	scenicSpots: Resource[];
	homestays: Resource[];
	foods: Resource[];
}
export interface Recommendation {
	villageId: number;
	totalScore: number;
	scoreBreakdown: Record<ScoreKey, { score: number; weight: number; contribution: number }>;
	matchedTags: string[];
	reasons: string[];
	distanceKm: number | null;
	scoreSources?: {
		village: { sourceType: EnvironmentScore['sourceType']; updatedAt: string };
		environment: {
			sourceType: EnvironmentScore['sourceType'];
			source: string;
			updatedAt: string;
			ruleVersion: string;
		};
	};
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
}
export interface RecommendationResponse {
	items: Recommendation[];
	villages?: Village[];
	meta: {
		effectiveWeights: Record<ScoreKey, number>;
		weightMode: Preferences['weightMode'];
		ruleVersion: string;
		excludedInsufficientData: number;
		excludedInsufficientResources?: number;
		filteredBudget: number;
		filteredDistance: number;
		excludedInvalidData?: number;
		totalCandidates?: number;
		totalEligible?: number;
		returnedCount?: number;
		limit?: number;
		runId?: number | null;
		ecoPreferenceRerank?: {
			ruleVersion: string;
			applied: boolean;
			maximumPositionBoost: number;
			affectedVillageCount: number;
		};
	};
}
export interface BrowsingEntry {
	villageId: number;
	viewedAt: string;
}
export interface LocalState {
	version: 1;
	preferences: Preferences;
	favoriteIds: number[];
	history: BrowsingEntry[];
}
import type { Provenance } from './provenance';

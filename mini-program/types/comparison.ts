import type { Preferences, Recommendation, ScoreKey, Village } from './tourism';
import type { EcoExperienceResponse } from './ecoExperience';
export interface ComparisonItem {
	id: number;
	available: boolean;
	village: Village | null;
	recommendation: Recommendation | null;
	resourceScorePending: boolean;
	updatedAt: string | null;
	notice: string;
}
export interface ComparisonResult {
	items: ComparisonItem[];
	preferences: Preferences;
	effectiveWeights: Record<ScoreKey, number>;
	ruleVersion: string;
	generatedAt: string;
	ecoExperienceComparison: EcoExperienceComparison;
}

export interface EcoExperienceComparison {
	status:
		| 'comparable'
		| 'insufficient-data'
		| 'demo-data'
		| 'evaluation-version-mismatch'
		| 'evaluation-date-mismatch';
	statusReason: string;
	preferenceNames: string[];
	dimensions: Array<{
		dimension: EcoExperienceResponse['strengths'][number]['dimension'];
		label: string;
		values: Array<{ villageId: number; villageName: string; score: number }>;
		spread: number;
	}>;
	villages: Array<{
		villageId: number;
		villageName: string;
		available: boolean;
		evaluationStatus: EcoExperienceResponse['evaluationStatus'];
		isDemo: boolean;
		recordDate: string | null;
		ruleVersion: string | null;
		evaluationEvidenceStatus: EcoExperienceResponse['evaluation']['evidenceStatus'];
		strengths: EcoExperienceResponse['strengths'];
		experiences: Array<{
			experienceType: { id: string; name: string };
			resourceId: number;
			resourceType: EcoExperienceResponse['recommendations'][number]['resourceType'];
			resourceName: string;
			relatedDimensions: Array<{
				dimension: EcoExperienceResponse['strengths'][number]['dimension'];
				label: string;
			}>;
			recommendationReason: string;
			evidenceStatus: EcoExperienceResponse['recommendations'][number]['evidenceStatus'];
			dataSource: EcoExperienceResponse['recommendations'][number]['dataSource'];
		}>;
		matchedInterests: string[];
	}>;
	preferenceConclusion: string;
	limitations: string[];
}
export type ComparisonFetcher = (
	ids: number[],
	preferences: Preferences,
) => Promise<ComparisonResult>;

import type { Preferences, Recommendation, ScoreKey, Village } from './tourism';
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
}
export type ComparisonFetcher = (
	ids: number[],
	preferences: Preferences,
) => Promise<ComparisonResult>;

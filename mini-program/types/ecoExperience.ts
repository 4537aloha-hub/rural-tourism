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

export interface EcoExperienceResponse {
	villageId: number;
	demoModeEnabled?: boolean;
	evaluationStatus: EcoEvaluationStatus;
	isDemo: boolean;
	evaluation: {
		id: number | null;
		recordDate: string | null;
		updatedAt: string | null;
		sourceType: 'demo' | 'manual' | 'monitor' | null;
		source: string | null;
		ruleVersion: string | null;
		evidenceStatus: EcoEvidenceStatus;
	};
	strengths: Array<{
		dimension: 'air' | 'water' | 'soil' | 'ecology' | 'garbage' | 'agriculture';
		label: string;
		score: number;
		leadOverOtherDimensions: number;
	}>;
	recommendations: Array<{
		experienceType: { id: string; name: string };
		resourceId: number;
		resourceType: 'scenic-spots' | 'homestays' | 'foods' | 'activities';
		resourceName: string;
		relatedDimensions: EcoExperienceResponse['strengths'];
		recommendationReason: string;
		evidenceStatus: EcoEvidenceStatus;
		dataSource: {
			status: EcoEvidenceStatus;
			sources: Array<{ title: string; publisher: string; collectedOn: string }>;
			reviewStatus: 'pending' | 'approved' | 'rejected' | null;
		};
		availability: 'active';
	}>;
	resourceEvidenceSummary: {
		active: number;
		unavailable: number;
		verified: number;
		demo: number;
		unverified: number;
		missingSource: number;
		needsReverification: number;
		truncated: boolean;
	};
	generatedAt: string;
}

export type EcoThemeStation = EcoExperienceResponse['recommendations'][number] & {
	stationOrder: number;
	coordinates: null;
	imageUrl: null;
	locationStatus: 'resource-coordinates-not-recorded';
};

export interface EcoThemeTourResponse extends EcoExperienceResponse {
	themes: Array<{
		id: string;
		name: string;
		stations: EcoThemeStation[];
	}>;
	route: {
		available: false;
		mode: 'ordered-stops-only';
		limitation: string;
	};
	limitations: string[];
}

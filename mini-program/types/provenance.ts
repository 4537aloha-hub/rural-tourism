export interface Provenance {
	identityKey?: string;
	kind: 'demo' | 'real';
	sources: {
		title: string;
		publisher: string;
		url: string;
		materialRef: string;
		publishedOn?: string | null;
		collectedOn: string;
	}[];
	verifiedOn: string | null;
	verificationNote: string;
	coordinateSystem: 'gcj02' | 'wgs84' | 'unknown';
	coordinateNote: string;
	imageType: 'ai-illustration' | 'field-photo' | 'licensed' | 'placeholder' | 'unknown';
	imageCredit: string;
	imageLicense: string;
	priceNote: string;
	fieldEvidence?: {
		fieldPath: string;
		verificationStatus: 'unverified' | 'verified' | 'rejected';
		verifiedOn: string | null;
		sourceIndexes: number[];
		reviewStatus: 'pending' | 'approved' | 'rejected';
		reviewedOn: string | null;
		updatedOn: string;
		note: string;
	}[];
	verificationStatus: 'unverified' | 'recorded' | 'needs-reverification';
	reviewStatus?: 'pending' | 'approved' | 'rejected';
}

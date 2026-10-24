export interface Provenance {
	kind: 'demo' | 'real';
	sources: {
		title: string;
		publisher: string;
		url: string;
		materialRef: string;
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
	verificationStatus: 'unverified' | 'recorded' | 'needs-reverification';
	reviewStatus?: 'pending' | 'approved' | 'rejected';
}

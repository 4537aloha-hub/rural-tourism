export interface ProvenanceInput {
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
}
export interface Provenance extends ProvenanceInput {
  verificationStatus: 'unverified' | 'recorded' | 'needs-reverification';
  reviewStatus: 'pending' | 'approved' | 'rejected';
}

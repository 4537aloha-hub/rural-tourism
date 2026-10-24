import type { ProvenanceInput } from './provenance';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export const reviewStatusNames: Record<ReviewStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
};
export interface ReviewEvent {
  requestId: string;
  decision: 'approved' | 'rejected';
  comment: string;
  evidenceConfirmed: boolean;
  reviewerId: number;
  reviewerName: string;
  reviewedAt: string;
  targetVersion: string;
  sourceSnapshot: Record<string, unknown> | null;
  contentSnapshot: Record<string, unknown>;
}
export interface ReviewTarget {
  id: number;
  kind: 'village' | 'scenic-spots' | 'homestays' | 'foods' | 'activities';
  label: string;
  version: string;
  status: ReviewStatus;
  source: ProvenanceInput | null;
  content: Record<string, unknown>;
  history: ReviewEvent[];
}
export interface SourceReviews {
  canReview: boolean;
  villageId: number;
  targets: ReviewTarget[];
}

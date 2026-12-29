import { createHash } from 'node:crypto';
import { provenanceSchema, type PublicProvenance } from '../validators/provenance.js';
import { reviewHistorySchema, type ReviewEvent } from '../validators/provenanceReview.js';
import { HttpError } from '../utils/errors.js';
const fields = [
  'id',
  'village_id',
  'name',
  'title',
  'subtitle',
  'address',
  'introduction',
  'description',
  'longitude',
  'latitude',
  'average_cost',
  'price',
  'unit',
  'cover',
  'gallery',
  'season',
  'opening_hours',
  'source_type',
  'start_date',
  'end_date',
  'status',
];
const numbers = new Set(['id', 'village_id', 'longitude', 'latitude', 'average_cost', 'price']);
const decode = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, canonical(item)]),
    );
  return value;
}
const hash = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
export function contentHash(row: Record<string, unknown>) {
  return hash(
    fields.map((key) => {
      const value = row[key] ?? null;
      return value !== null && numbers.has(key)
        ? Number(value)
        : key === 'gallery'
          ? decode(value)
          : value;
    }),
  );
}
export const provenanceVersion = (row: Record<string, unknown>) =>
  hash([contentHash(row), decode(row.data_provenance ?? null)]);
export function provenanceMetadata(row: Record<string, unknown>): Record<string, unknown> | null {
  const value = decode(row.data_provenance);
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
export function provenanceInput(row: Record<string, unknown>) {
  const stored = provenanceMetadata(row);
  if (!stored) return null;
  const { contentHash: _hash, reviewHistory: _history, ...input } = stored;
  void _hash;
  void _history;
  return Object.keys(input).length ? input : null;
}
export function provenanceTargetVersion(row: Record<string, unknown>) {
  return hash([contentHash(row), provenanceInput(row)]);
}
export function provenanceContentSnapshot(row: Record<string, unknown>) {
  return Object.fromEntries(fields.filter((key) => key in row).map((key) => [key, row[key]]));
}
export function provenanceReviewHistory(row: Record<string, unknown>): ReviewEvent[] {
  const parsed = reviewHistorySchema.safeParse(provenanceMetadata(row)?.reviewHistory ?? []);
  if (!parsed.success) throw new HttpError(409, '审核历史结构异常，停止保存以保护原有记录');
  return parsed.data;
}
export function provenanceReviewState(row: Record<string, unknown>) {
  const history = provenanceReviewHistory(row);
  const latest = history.at(-1);
  const current = latest?.targetVersion === provenanceTargetVersion(row) ? latest : null;
  return { status: current?.decision ?? ('pending' as const), current, history };
}
export function publicProvenance(row: Record<string, unknown>): PublicProvenance | null {
  const stored = decode(row.data_provenance);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
  const {
    contentHash: savedHash,
    reviewHistory: _history,
    ...input
  } = stored as Record<string, unknown>;
  void _history;
  const parsed = provenanceSchema.safeParse(input);
  if (!parsed.success) return null;
  const changed = savedHash !== contentHash(row);
  let review: ReturnType<typeof provenanceReviewState>;
  try {
    review = provenanceReviewState(row);
  } catch {
    return null;
  }
  const real = parsed.data.kind === 'real';
  const approved = review.status === 'approved';
  return {
    ...parsed.data,
    fieldEvidence: changed
      ? parsed.data.fieldEvidence?.map((evidence) => ({
          ...evidence,
          verificationStatus: 'unverified' as const,
          verifiedOn: null,
          reviewStatus: 'pending' as const,
          reviewedOn: null,
        }))
      : parsed.data.fieldEvidence,
    reviewStatus: review.status,
    verifiedOn: real
      ? approved
        ? review.current!.reviewedAt.slice(0, 10)
        : null
      : changed
        ? null
        : parsed.data.verifiedOn,
    verificationNote: real && approved ? review.current!.comment : parsed.data.verificationNote,
    verificationStatus: changed
      ? 'needs-reverification'
      : real
        ? approved
          ? 'recorded'
          : 'unverified'
        : parsed.data.verifiedOn
          ? 'recorded'
          : 'unverified',
  };
}

import { provenanceSchema } from '../validators/provenance.js';
import {
  reviewInputSchema,
  reviewEventSchema,
  type ReviewInput,
} from '../validators/provenanceReview.js';
import { HttpError } from '../utils/errors.js';
import {
  contentHash,
  provenanceContentSnapshot,
  provenanceInput,
  provenanceMetadata,
  provenanceReviewHistory,
  provenanceReviewState,
  provenanceTargetVersion,
  provenanceVersion,
} from './provenance.js';

export function prepareSourceReview(
  row: Record<string, unknown>,
  actor: { id: number; nickname: string },
  value: ReviewInput,
) {
  const input = reviewInputSchema.parse(value);
  const state = provenanceReviewState(row);
  const replay = state.history.find((entry) => entry.requestId === input.requestId);
  if (replay) {
    if (
      replay.reviewerId !== actor.id ||
      replay.baseVersion !== input.version ||
      replay.decision !== input.decision ||
      replay.comment !== input.comment ||
      replay.evidenceConfirmed !== input.evidenceConfirmed ||
      state.current?.requestId !== replay.requestId
    )
      throw new HttpError(409, '重复请求与原审核不一致或资料已变化，请刷新');
    return { replayed: true, event: replay, stored: provenanceMetadata(row)! };
  }
  if (input.version !== provenanceVersion(row))
    throw new HttpError(409, '资料或审核状态已变化，请重新加载');
  if (state.current?.decision === input.decision)
    throw new HttpError(409, '当前版本已有相同审核结论，请勿重复提交');
  if (state.history.length >= 200)
    throw new HttpError(409, '审核历史达到安全上限，停止追加，原有历史已保留');
  const source = provenanceInput(row);
  if (input.decision === 'approved') {
    const parsed = provenanceSchema.safeParse(source);
    if (
      !parsed.success ||
      parsed.data.kind !== 'real' ||
      !parsed.data.sources.length ||
      row.source_type === 'demo'
    )
      throw new HttpError(
        400,
        '仅可通过具有完整来源机构、材料依据和采集日期的真实资料；缺失或演示资料不能核实',
      );
  }
  const event = reviewEventSchema.parse({
    requestId: input.requestId,
    decision: input.decision,
    comment: input.comment,
    evidenceConfirmed: input.evidenceConfirmed,
    baseVersion: input.version,
    reviewerId: actor.id,
    reviewerName: actor.nickname,
    reviewedAt: new Date().toISOString(),
    targetVersion: provenanceTargetVersion(row),
    sourceSnapshot: source,
    contentSnapshot: provenanceContentSnapshot(row),
  });
  const stored = {
    ...provenanceMetadata(row),
    ...(input.decision === 'approved' ? { contentHash: contentHash(row) } : {}),
    reviewHistory: [...provenanceReviewHistory(row), event],
  };
  return { replayed: false, event, stored };
}

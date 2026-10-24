import { z } from 'zod';

const version = z.string().regex(/^[a-f0-9]{64}$/);
export const reviewKindSchema = z.enum([
  'village',
  'scenic-spots',
  'homestays',
  'foods',
  'activities',
]);
export const reviewInputSchema = z
  .object({
    version,
    requestId: z.string().uuid(),
    decision: z.enum(['approved', 'rejected']),
    comment: z.string().trim().min(2).max(1000),
    evidenceConfirmed: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.decision === 'approved' && (!value.evidenceConfirmed || value.comment.length < 10))
      ctx.addIssue({
        code: 'custom',
        path: ['evidenceConfirmed'],
        message: '通过审核须确认已核对原始证据，并填写至少10字的核验意见',
      });
  });
// 仅服务端可写，普通来源编辑请求不能传入此结构。
export const reviewEventSchema = z
  .object({
    requestId: z.string().uuid(),
    decision: z.enum(['approved', 'rejected']),
    comment: z.string().min(2).max(1000),
    evidenceConfirmed: z.boolean(),
    reviewerId: z.number().int().positive(),
    reviewerName: z.string().max(100),
    reviewedAt: z.string().datetime(),
    baseVersion: version,
    targetVersion: version,
    sourceSnapshot: z.record(z.unknown()).nullable(),
    contentSnapshot: z.record(z.unknown()),
  })
  .strict();
export const reviewHistorySchema = z.array(reviewEventSchema).max(200);
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewEvent = z.infer<typeof reviewEventSchema>;
export type ReviewKind = z.infer<typeof reviewKindSchema>;

import { z } from 'zod';
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value &&
      value <= new Date().toISOString().slice(0, 10)
    );
  }, '日期必须有效且不晚于当前 UTC 日期');
const sourceUrl = z
  .string()
  .max(500)
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password &&
        !url.hash &&
        !url.search &&
        !/\s/.test(value)
      );
    } catch {
      return false;
    }
  }, '来源链接须为无凭证、查询参数或片段的 HTTP(S) 地址');
const fieldEvidenceSchema = z
  .object({
    fieldPath: z.string().trim().min(1).max(100),
    verificationStatus: z.enum(['unverified', 'verified', 'rejected']),
    verifiedOn: date.nullable(),
    sourceIndexes: z.array(z.number().int().min(0).max(4)).max(5),
    reviewStatus: z.enum(['pending', 'approved', 'rejected']),
    reviewedOn: date.nullable(),
    updatedOn: date,
    note: z.string().trim().max(500),
  })
  .strict();
export const provenanceSchema = z
  .object({
    identityKey: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(100)
      .optional(),
    kind: z.enum(['demo', 'real']),
    sources: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            publisher: z.string().trim().min(1).max(100),
            url: sourceUrl,
            materialRef: z.string().trim().max(200),
            publishedOn: date.nullable().optional(),
            collectedOn: date,
          })
          .strict()
          .refine((value) => !!value.url || !!value.materialRef, '来源链接或材料编号至少填写一项'),
      )
      .max(5),
    verifiedOn: date.nullable(),
    verificationNote: z.string().trim().max(1000),
    coordinateSystem: z.enum(['gcj02', 'wgs84', 'unknown']),
    coordinateNote: z.string().trim().max(500),
    imageType: z.enum(['ai-illustration', 'field-photo', 'licensed', 'placeholder', 'unknown']),
    imageCredit: z.string().trim().max(300),
    imageLicense: z.string().trim().max(500),
    priceNote: z.string().trim().max(500),
    fieldEvidence: z.array(fieldEvidenceSchema).max(50).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.kind === 'real' && !value.sources.length)
      ctx.addIssue({ code: 'custom', path: ['sources'], message: '真实资料必须提供来源材料' });
    if (value.verifiedOn && (!value.sources.length || !value.verificationNote))
      ctx.addIssue({ code: 'custom', path: ['verifiedOn'], message: '核实日期需要来源及核实说明' });
    if (
      ['field-photo', 'licensed'].includes(value.imageType) &&
      (!value.imageCredit || !value.imageLicense)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['imageLicense'],
        message: '实地/授权图片需要来源及授权依据',
      });
    const fieldPaths = new Set<string>();
    for (const [index, evidence] of (value.fieldEvidence ?? []).entries()) {
      if (fieldPaths.has(evidence.fieldPath))
        ctx.addIssue({
          code: 'custom',
          path: ['fieldEvidence', index, 'fieldPath'],
          message: '同一字段只能有一条当前核验记录',
        });
      fieldPaths.add(evidence.fieldPath);
      if (evidence.sourceIndexes.some((sourceIndex) => sourceIndex >= value.sources.length))
        ctx.addIssue({
          code: 'custom',
          path: ['fieldEvidence', index, 'sourceIndexes'],
          message: '字段来源索引必须对应本条资料来源',
        });
      if (
        evidence.verificationStatus === 'verified' &&
        (!evidence.sourceIndexes.length || !evidence.verifiedOn)
      )
        ctx.addIssue({
          code: 'custom',
          path: ['fieldEvidence', index],
          message: '字段核验通过必须有来源和核验日期',
        });
      if (evidence.verificationStatus !== 'verified' && evidence.verifiedOn)
        ctx.addIssue({
          code: 'custom',
          path: ['fieldEvidence', index, 'verifiedOn'],
          message: '未核验字段不能填写核验日期',
        });
      if (
        evidence.reviewStatus !== 'pending' &&
        (!evidence.reviewedOn || evidence.verificationStatus !== 'verified')
      )
        ctx.addIssue({
          code: 'custom',
          path: ['fieldEvidence', index, 'reviewedOn'],
          message: '字段审核状态须有审核日期且字段来源已核验',
        });
    }
  });
export const saveProvenanceSchema = z
  .object({ version: z.string().regex(/^[a-f0-9]{64}$/), provenance: provenanceSchema })
  .strict();
export type ProvenanceInput = z.infer<typeof provenanceSchema>;
export type PublicProvenance = ProvenanceInput & {
  verificationStatus: 'unverified' | 'recorded' | 'needs-reverification';
  reviewStatus: 'pending' | 'approved' | 'rejected';
};

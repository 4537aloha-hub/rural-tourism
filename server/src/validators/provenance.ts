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
export const provenanceSchema = z
  .object({
    kind: z.enum(['demo', 'real']),
    sources: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            publisher: z.string().trim().min(1).max(100),
            url: sourceUrl,
            materialRef: z.string().trim().max(200),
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
  });
export const saveProvenanceSchema = z
  .object({ version: z.string().regex(/^[a-f0-9]{64}$/), provenance: provenanceSchema })
  .strict();
export type ProvenanceInput = z.infer<typeof provenanceSchema>;
export type PublicProvenance = ProvenanceInput & {
  verificationStatus: 'unverified' | 'recorded' | 'needs-reverification';
  reviewStatus: 'pending' | 'approved' | 'rejected';
};

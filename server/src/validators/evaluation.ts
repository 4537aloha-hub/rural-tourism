import { z } from 'zod';
import { METRIC_KEYS, METRIC_RULES, RAW_RULE_VERSION } from '../config/evaluation.js';

const recordDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value &&
      value <= new Date().toISOString().slice(0, 10)
    );
  }, '评价日期必须有效且不晚于当前 UTC 日期');
const score = z.number().finite().min(0).max(100).multipleOf(0.001);
const provenance = {
  recordDate,
  sourceType: z.enum(['demo', 'manual']),
  source: z.string().trim().min(1).max(300),
};
export const metricEvidenceSchema = z
  .object({
    publisher: z.string().trim().min(1).max(100),
    sourceUrl: z
      .string()
      .trim()
      .max(500)
      .refine((value) => {
        if (!value) return true;
        try {
          const url = new URL(value);
          return (
            ['https:', 'http:'].includes(url.protocol) &&
            !!url.hostname &&
            !url.username &&
            !url.password &&
            !/\s/.test(value)
          );
        } catch {
          return false;
        }
      }, '来源链接须为无凭证的HTTP(S)地址'),
    materialRef: z.string().trim().max(300),
    statisticalYear: z.number().int().min(1900).max(new Date().getUTCFullYear()).nullable(),
    observationDate: recordDate.nullable(),
    spatialScope: z.enum(['village', 'town', 'county', 'other', 'unknown']),
    areaName: z.string().trim().min(1).max(300),
    villageId: z.number().int().positive().max(2147483647).nullable(),
    verificationStatus: z.enum(['pending', 'verified', 'rejected']),
    verifiedOn: recordDate.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.sourceUrl && !value.materialRef)
      context.addIssue({
        code: 'custom',
        path: ['sourceUrl'],
        message: '须提供来源URL或可核验的原始材料编号',
      });
    if (value.statisticalYear === null && value.observationDate === null)
      context.addIssue({
        code: 'custom',
        path: ['statisticalYear'],
        message: '须提供统计年份或观测日期',
      });
  });
const metric = (rule: { label: string; unit: string; minimum: number; maximum: number }) =>
  z
    .object({
      value: z
        .number({
          required_error: `${rule.label}必须提供数值或NULL`,
          invalid_type_error: `${rule.label}必须为有限数值或NULL`,
        })
        .finite(`${rule.label}必须为有限数值`)
        .min(rule.minimum, `${rule.label}不得小于${rule.minimum} ${rule.unit}`)
        .max(rule.maximum, `${rule.label}不得大于${rule.maximum} ${rule.unit}`)
        .multipleOf(0.001, `${rule.label}最多保留三位小数`)
        .nullable(),
      unit: z.literal(rule.unit),
      evidence: metricEvidenceSchema.optional(),
    })
    .strict();
export const rawMetricsSchema = z
  .object({
    pm25: metric(METRIC_RULES.pm25),
    sewageTreatmentRate: metric(METRIC_RULES.sewageTreatmentRate),
    soilOrganicMatter: metric(METRIC_RULES.soilOrganicMatter),
    forestCoverageRate: metric(METRIC_RULES.forestCoverageRate),
    harmlessWasteTreatmentRate: metric(METRIC_RULES.harmlessWasteTreatmentRate),
    agriculturalFilmRecoveryRate: metric(METRIC_RULES.agriculturalFilmRecoveryRate),
  })
  .strict();
// 仅向客户端补充生态原始数值的错误信息，不暴露来源材料或其他请求内容。
// 同时兼容录入请求的 metrics.key.value 和历史原始记录重算的 key.value 路径。
export function environmentMetricError(error: z.ZodError): string | undefined {
  const issue = error.issues.find(({ path }) => {
    const metricPath = path.length === 3 && path[0] === 'metrics' ? path.slice(1) : path;
    return (
      metricPath.length === 2 &&
      METRIC_KEYS.some((key) => key === metricPath[0]) &&
      metricPath[1] === 'value'
    );
  });
  return issue ? `${issue.path.join('.')}: ${issue.message}` : undefined;
}
export const environmentInputSchema = z.discriminatedUnion('mode', [
  z.object({ ...provenance, mode: z.literal('raw'), metrics: rawMetricsSchema }).strict(),
  z
    .object({
      ...provenance,
      mode: z.literal('scores'),
      scores: z
        .object({
          air: score.nullable(),
          water: score.nullable(),
          soil: score.nullable(),
          ecology: score.nullable(),
          garbage: score.nullable(),
          agriculture: score.nullable(),
        })
        .strict(),
    })
    .strict(),
]);
export const recalculateSchema = z.object({ ruleVersion: z.literal(RAW_RULE_VERSION) }).strict();
export const evaluationHistorySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();
export const resourceEvaluationSchema = z
  .object({
    ...provenance,
    scores: z
      .object({
        landscape: score,
        culture: score,
        activities: score,
        accommodation: score,
        dining: score,
        transport: score,
        facilities: score,
        visitorRating: score,
      })
      .strict(),
  })
  .strict();
export type EnvironmentInput = z.infer<typeof environmentInputSchema>;
export type ResourceEvaluationInput = z.infer<typeof resourceEvaluationSchema>;

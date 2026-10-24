import { z } from 'zod';
import { preferencesSchema, listSchema } from './tourism.js';
const id = z.number().int().min(1).max(2147483647);
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const date = new Date(`${v}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
  }, '日期无效');
export const travelPageSchema = listSchema.pick({ page: true, pageSize: true }).strict();
export const visitSchema = z.object({ villageId: id }).strict();
export const reviewSchema = z
  .object({ rating: z.number().int().min(1).max(5), content: z.string().trim().min(5).max(1000) })
  .strict();
export const reviewDecisionSchema = z
  .object({ status: z.enum(['approved', 'rejected']), version: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict();
export const adminReviewPageSchema = travelPageSchema
  .extend({ status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']).optional() })
  .strict();
export const activitySchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    description: z.string().max(5000),
    startDate: calendarDate,
    endDate: calendarDate,
    price: z.number().finite().min(0).max(9999999.99).multipleOf(0.01),
    unit: z.string().trim().min(1).max(100),
    sourceType: z.enum(['demo', 'manual']),
    status: z.enum(['active', 'disabled']),
  })
  .strict()
  .refine((v) => v.startDate <= v.endDate, '结束日期不得早于开始日期');
export const tripInputSchema = z
  .object({
    startDate: calendarDate,
    days: z.number().int().min(1).max(7),
    peopleCount: z.number().int().min(1).max(20),
    totalBudget: z.number().finite().positive().max(9999999.99).multipleOf(0.01),
    preferences: preferencesSchema,
  })
  .strict()
  .refine((v) => {
    const today = new Date().toISOString().slice(0, 10),
      latest = new Date();
    latest.setUTCDate(latest.getUTCDate() + 365);
    return v.startDate >= today && v.startDate <= latest.toISOString().slice(0, 10);
  }, '出行日期须在当前 UTC 日期至未来 365 天内');
export type TripInput = z.infer<typeof tripInputSchema>;
export type ActivityInput = z.infer<typeof activitySchema>;
export type ReviewInput = z.infer<typeof reviewSchema>;

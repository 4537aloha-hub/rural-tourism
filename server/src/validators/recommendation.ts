import { z } from 'zod';
import { preferencesSchema } from './tourism.js';

export const recommendationSchema = z
  .object({
    preferences: preferencesSchema,
    sort: z
      .enum(['recommended', 'distance', 'environment', 'tourism', 'price'])
      .default('recommended'),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.sort === 'distance' && input.preferences.origin === null)
      context.addIssue({ code: 'custom', message: '距离排序需要出发地' });
  });
export const recommendationHistorySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const recommendationDeleteSchema = z
  .object({
    ids: z.array(z.number().int().positive()).min(1).max(100).optional(),
  })
  .strict();

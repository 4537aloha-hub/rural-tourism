import { z } from 'zod';
import { preferencesSchema } from './tourism.js';
export const comparisonSchema = z
  .object({
    villageIds: z
      .array(z.number().int().positive().max(2147483647))
      .min(2)
      .max(3)
      .refine((ids) => new Set(ids).size === ids.length, '请选择2～3个不同乡村'),
    preferences: preferencesSchema,
  })
  .strict();
export type ComparisonInput = z.infer<typeof comparisonSchema>;

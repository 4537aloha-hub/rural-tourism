import { z } from 'zod';

export const correctionFieldSchema = z.enum([
  'address',
  'coordinates',
  'averageCost',
  'openingHours',
  'season',
  'introduction',
  'status',
  'other',
]);

export const createCorrectionSchema = z
  .object({
    fieldPath: correctionFieldSchema,
    description: z.string().trim().min(4, '请至少输入 4 个字的纠错说明').max(500),
    suggestedValue: z.string().trim().max(300).default(''),
  })
  .strict();

export const listCorrectionsQuerySchema = z
  .object({
    status: z.enum(['all', 'pending', 'resolved', 'dismissed']).default('all'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const handleCorrectionSchema = z
  .object({
    status: z.enum(['resolved', 'dismissed']),
    resolutionNote: z.string().trim().min(2, '请填写处理说明').max(500),
  })
  .strict();

export type CreateCorrectionInput = z.infer<typeof createCorrectionSchema>;
export type ListCorrectionsQuery = z.infer<typeof listCorrectionsQuerySchema>;
export type HandleCorrectionInput = z.infer<typeof handleCorrectionSchema>;

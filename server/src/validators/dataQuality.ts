import { z } from 'zod';
import { pathId } from './tourism.js';

export const qualityTypes = [
  'coordinates',
  'images',
  'provenance',
  'environment-data',
  'environment-score',
  'resource-source',
] as const;
export const qualityStates = [
  'missing',
  'pending-review',
  'incomplete',
  'verified',
  'not-applicable',
] as const;
export const dataQualityQuerySchema = z
  .object({
    villageId: pathId.optional(),
    kind: z.enum(['real', 'demo', 'all']).default('real'),
    problemType: z.enum(['all', ...qualityTypes]).default('all'),
    checkStatus: z.enum(['all', ...qualityStates]).default('all'),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();
export type DataQualityQuery = z.infer<typeof dataQualityQuerySchema>;
export type QualityType = (typeof qualityTypes)[number];
export type QualityState = (typeof qualityStates)[number];

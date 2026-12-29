import { z } from 'zod';
import { ECO_RECOMMENDATION_LIMIT } from '../domain/eco-experience/rules.js';

export const ecoExperienceQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(ECO_RECOMMENDATION_LIMIT).default(20),
  })
  .strict();

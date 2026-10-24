import { RESOURCE_KEYS, RESOURCE_WEIGHTS } from '../config/evaluation.js';
import type { ResourceScoreKey } from '../types/evaluation.js';

export function calculateResourceScore(scores: Record<ResourceScoreKey, number>) {
  if (
    RESOURCE_KEYS.some(
      (key) => !Number.isFinite(scores[key]) || scores[key] < 0 || scores[key] > 100,
    )
  )
    throw new Error('资源分项必须完整且在 0～100 之间');
  return (
    Math.round(
      (RESOURCE_KEYS.reduce((sum, key) => sum + scores[key] * RESOURCE_WEIGHTS[key], 0) +
        Number.EPSILON) *
        100,
    ) / 100
  );
}

import type { FocusKey, ScoreKey } from '../types/tourism.js';

export const RECOMMENDATION_RULE_VERSION = 'recommendation-v1';
export const DEFAULT_RECOMMENDATION_WEIGHTS: Readonly<Record<ScoreKey, number>> = Object.freeze({
  preference: 0.3,
  tourism: 0.25,
  environment: 0.2,
  transport: 0.1,
  accommodation: 0.05,
  price: 0.1,
});
export const FOCUS_KEYS: readonly FocusKey[] = [
  'tourism',
  'environment',
  'transport',
  'accommodation',
  'price',
];
export const PRICE_REFERENCE_MINIMUM = 300;
export const EARTH_RADIUS_KM = 6371;

import type { Village } from './tourism.js';
import type { TripInput } from '../validators/travel.js';
export interface Activity {
  provenance?: PublicProvenance | null;
  provenanceVersion?: string;
  id: number;
  villageId: number;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  price: number;
  unit: string;
  sourceType: 'demo' | 'manual';
  status: 'active' | 'disabled';
}
export interface Review {
  id: number;
  rating: number;
  content: string;
  nickname: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  updatedAt: string;
  version: string;
}
export interface TripDay {
  day: number;
  date: string;
  village: Village;
  estimatedCost: number;
  recommendationScore: number;
  schedule: { time: string; title: string; description: string }[];
}
export interface TripPlan {
  input: TripInput;
  days: TripDay[];
  estimatedCost: number;
  remainingBudget: number;
  ruleVersion: string;
  notice: string;
}
export interface TripPreview {
  plan: TripPlan | null;
  reasons: string[];
  availableCount: number;
  minimumEstimatedCost: number | null;
  ruleVersion: string;
}
import type { PublicProvenance } from '../validators/provenance.js';

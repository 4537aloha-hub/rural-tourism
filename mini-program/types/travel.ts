import type { Village, Preferences, RecommendationResponse } from './tourism';
import type { Provenance } from './provenance';
export interface Activity {
	provenance?: Provenance | null;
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
}
export interface TripInput {
	startDate: string;
	days: number;
	peopleCount: number;
	totalBudget: number;
	preferences: Preferences;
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
export interface TripRecord {
	id: number;
	createdAt: string;
	plan: TripPlan;
}
export type RecommendationRun = RecommendationResponse & {
	id: number;
	createdAt: string;
	status?: 'active' | 'deleted';
	deletedAt?: string | null;
	input: { preferences: Preferences; sort: string; limit: number };
};
export interface HistoryEntry {
	villageId: number;
	viewedAt: string;
	village: Village;
	available: boolean;
}
export interface Page<T> {
	items: T[];
	total: number;
	page?: number;
	pageSize?: number;
}

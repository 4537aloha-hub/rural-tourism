import type { RecommendationRun, Review, TripRecord } from '../types/travel';
import type { Preferences, RecommendationResponse, SortMode } from '../types/tourism';

export type LocalTravelState = {
	trips: TripRecord[];
	runs: RecommendationRun[];
	reviews: Record<string, Review>;
};

export function readTravel(): LocalTravelState {
	try {
		const value = uni.getStorageSync('rural-travel-mock-v1');
		const data = typeof value === 'string' ? JSON.parse(value) : value;
		if (
			data &&
			Array.isArray(data.trips) &&
			Array.isArray(data.runs) &&
			data.reviews &&
			typeof data.reviews === 'object'
		)
			return data as LocalTravelState;
	} catch {
		/* 本地损坏时保留原缓存并显示空列表。 */
	}
	return { trips: [], runs: [], reviews: {} };
}

export function writeTravel(value: LocalTravelState) {
	try {
		uni.setStorageSync('rural-travel-mock-v1', JSON.stringify(value));
	} catch {
		throw new Error('本机保存失败，请重试');
	}
}

export function nextLocalId(values: { id: number }[]) {
	return Math.max(Date.now(), ...values.map((v) => v.id + 1));
}

export function saveLocalRecommendationRun(
	response: RecommendationResponse,
	input: { preferences: Preferences; sort: SortMode; limit: number },
) {
	const state = readTravel();
	const run: RecommendationRun = JSON.parse(
		JSON.stringify({
			...response,
			id: nextLocalId(state.runs),
			createdAt: new Date().toISOString(),
			input,
		}),
	);
	state.runs = [run, ...state.runs].slice(0, 20);
	try {
		writeTravel(state);
		return true;
	} catch {
		return false;
	}
}

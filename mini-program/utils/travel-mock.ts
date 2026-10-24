import type { Activity, RecommendationRun, Review, TripRecord } from '../types/travel';
import { DEMO_VILLAGES } from '../mock/villages';
export const DEMO_ACTIVITIES: Activity[] = DEMO_VILLAGES.map((v) => ({
	id: v.id,
	villageId: v.id,
	title: `${v.name}乡野体验（演示）`,
	description: '虚构活动，用于界面与规则演示；不接受报名，不代表真实举办。',
	startDate: '2026-11-01',
	endDate: '2026-12-01',
	price: 30,
	unit: '参考费用 / 人',
	sourceType: 'demo',
	status: 'active',
}));
type MockState = {
	trips: TripRecord[];
	runs: RecommendationRun[];
	reviews: Record<string, Review>;
};
export function readTravel(): MockState {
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
			return data as MockState;
	} catch {
		/* 本地损坏时保留原缓存并显示空列表。 */
	}
	return { trips: [], runs: [], reviews: {} };
}
export function writeTravel(value: MockState) {
	try {
		uni.setStorageSync('rural-travel-mock-v1', JSON.stringify(value));
	} catch {
		throw new Error('本机保存失败，请重试');
	}
}
export function nextLocalId(values: { id: number }[]) {
	return Math.max(Date.now(), ...values.map((v) => v.id + 1));
}

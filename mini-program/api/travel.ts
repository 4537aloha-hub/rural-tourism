import { request } from '../utils/request';
import { DATA_SOURCE } from './runtime';
import { tourismApi } from './tourism';
import { calculateTrip } from '../utils/trip';
import { readTravel, writeTravel, nextLocalId } from '../utils/travel-storage';

async function loadMockTravel() {
	const [{ DEMO_VILLAGES }, { recommendDemo }, { DEMO_ACTIVITIES }] = await Promise.all([
		import('../mock/villages'),
		import('../mock/recommendation'),
		import('../utils/travel-mock'),
	]);
	return { DEMO_VILLAGES, recommendDemo, DEMO_ACTIVITIES };
}
import type {
	Activity,
	Review,
	HistoryEntry,
	Page,
	TripInput,
	TripPreview,
	TripRecord,
	RecommendationRun,
} from '../types/travel';
import type { Resource } from '../types/tourism';
export const travelApi = {
	async activities(id: number): Promise<Page<Activity>> {
		if (DATA_SOURCE === 'api') return request(`/villages/${id}/activities`);
		const { DEMO_ACTIVITIES } = await loadMockTravel();
		return { items: DEMO_ACTIVITIES.filter((a) => a.villageId === id), total: 1 };
	},
	async activity(id: number): Promise<Activity> {
		if (DATA_SOURCE === 'api') return request(`/activities/${id}`);
		const { DEMO_ACTIVITIES } = await loadMockTravel();
		const value = DEMO_ACTIVITIES.find((a) => a.id === id);
		if (!value) throw new Error('活动不存在');
		return value;
	},
	async resource(
		kind: string,
		villageId: number,
		index: number,
		resourceId?: number,
	): Promise<{ resource: Resource; villageId: number }> {
		if (!['scenic-spots', 'homestays', 'foods'].includes(kind)) throw new Error('资源类型无效');
		if (DATA_SOURCE === 'api') {
			if (!resourceId || !Number.isInteger(resourceId)) throw new Error('资源编号无效');
			const resource = await request<Resource & { villageId: number }>(
				`/${kind}/${resourceId}`,
			);
			if (resource.villageId !== villageId) throw new Error('资源不属于此乡村');
			return { resource, villageId: resource.villageId };
		}
		const v = await tourismApi.village(villageId);
		const resources =
			kind === 'scenic-spots'
				? v.scenicSpots
				: kind === 'homestays'
					? v.homestays
					: kind === 'foods'
						? v.foods
						: null;
		if (!resources || !Number.isInteger(index) || index < 0 || !resources[index])
			throw new Error('资源不存在');
		const resource = resources[index]!;
		return { resource, villageId };
	},
	async reviews(id: number, page = 1): Promise<Page<Review>> {
		return DATA_SOURCE === 'api'
			? request(`/villages/${id}/reviews?page=${page}&pageSize=10`)
			: { items: [], total: 0 };
	},
	async ownReview(id: number): Promise<Review | null> {
		return DATA_SOURCE === 'api'
			? request(`/villages/${id}/reviews/mine`)
			: (readTravel().reviews[String(id)] ?? null);
	},
	async review(id: number, rating: number, content: string): Promise<Review> {
		if (DATA_SOURCE === 'api')
			return request(`/villages/${id}/reviews/mine`, 'PUT', { rating, content });
		if (
			!Number.isInteger(rating) ||
			rating < 1 ||
			rating > 5 ||
			content.trim().length < 5 ||
			content.trim().length > 1000
		)
			throw new Error('请填写1～5分和5～1000字评价');
		const state = readTravel(),
			value: Review = {
				id,
				rating,
				content: content.trim(),
				nickname: '游客',
				status: 'pending',
				updatedAt: new Date().toISOString(),
			};
		state.reviews[String(id)] = value;
		writeTravel(state);
		return value;
	},
	async withdraw(id: number) {
		if (DATA_SOURCE === 'api') return request(`/villages/${id}/reviews/mine`, 'DELETE');
		const state = readTravel();
		if (state.reviews[String(id)]) state.reviews[String(id)]!.status = 'withdrawn';
		writeTravel(state);
	},
	history(page = 1): Promise<Page<HistoryEntry>> {
		return request(`/history?page=${page}&pageSize=20`);
	},
	visit(villageId: number) {
		return request('/history', 'POST', { villageId });
	},
	clearHistory() {
		return request('/history', 'DELETE');
	},
	async preview(input: TripInput): Promise<TripPreview> {
		if (DATA_SOURCE === 'api') return request('/trips/preview', 'POST', input);
		const { DEMO_VILLAGES, recommendDemo, DEMO_ACTIVITIES } = await loadMockTravel();
		return calculateTrip(
			DEMO_VILLAGES,
			recommendDemo(DEMO_VILLAGES, input.preferences, 'recommended').items,
			DEMO_ACTIVITIES,
			input,
		);
	},
	async saveTrip(input: TripInput): Promise<TripRecord> {
		if (DATA_SOURCE === 'api') return request('/trips', 'POST', input);
		const preview = await travelApi.preview(input);
		if (!preview.plan) throw new Error(preview.reasons.join(' '));
		const state = readTravel(),
			record = {
				id: nextLocalId(state.trips),
				createdAt: new Date().toISOString(),
				plan: preview.plan,
			};
		state.trips = [record, ...state.trips].slice(0, 20);
		writeTravel(state);
		return record;
	},
	async trips(page = 1): Promise<Page<TripRecord>> {
		if (DATA_SOURCE === 'api') return request(`/trips?page=${page}&pageSize=10`);
		const all = readTravel().trips;
		return { items: all.slice((page - 1) * 10, page * 10), total: all.length };
	},
	async trip(id: number): Promise<TripRecord> {
		if (DATA_SOURCE === 'api') return request(`/trips/${id}`);
		const value = readTravel().trips.find((t) => t.id === id);
		if (!value) throw new Error('行程不存在');
		return value;
	},
	async deleteTrip(id: number) {
		if (DATA_SOURCE === 'api') return request(`/trips/${id}`, 'DELETE');
		const state = readTravel();
		state.trips = state.trips.filter((t) => t.id !== id);
		writeTravel(state);
	},
	async runs(page = 1, guest = false): Promise<Page<RecommendationRun>> {
		if (DATA_SOURCE === 'api' && !guest)
			return request(`/recommendations?page=${page}&pageSize=10`);
		const all = readTravel().runs.filter((r) => r.status !== 'deleted' && !r.deletedAt);
		return { items: all.slice((page - 1) * 10, page * 10), total: all.length };
	},
	async run(id: number, guest = false): Promise<RecommendationRun> {
		if (DATA_SOURCE === 'api' && !guest) return request(`/recommendations/${id}`);
		const value = readTravel().runs.find(
			(t) => t.id === id && t.status !== 'deleted' && !t.deletedAt,
		);
		if (!value) throw new Error('推荐记录不存在');
		return value;
	},
	async deleteRun(id: number, guest = false): Promise<{ deleted: boolean; deletedCount: number }> {
		if (DATA_SOURCE === 'api' && !guest) return request(`/recommendations/${id}`, 'DELETE');
		const state = readTravel();
		const now = new Date().toISOString();
		let deletedCount = 0;
		state.runs = state.runs.map((run) => {
			if (run.id === id && run.status !== 'deleted' && !run.deletedAt) {
				deletedCount++;
				return { ...run, status: 'deleted' as const, deletedAt: now };
			}
			return run;
		});
		if (!deletedCount) throw new Error('推荐记录不存在');
		writeTravel(state);
		return { deleted: true, deletedCount };
	},
	async deleteRuns(
		ids?: number[],
		guest = false,
	): Promise<{ deleted: boolean; deletedCount: number }> {
		if (DATA_SOURCE === 'api' && !guest) {
			return request('/recommendations/batch-delete', 'POST', ids?.length ? { ids } : {});
		}
		const state = readTravel();
		const now = new Date().toISOString();
		const targetSet = ids?.length ? new Set(ids) : null;
		let deletedCount = 0;
		state.runs = state.runs.map((run) => {
			const active = run.status !== 'deleted' && !run.deletedAt;
			if (active && (!targetSet || targetSet.has(run.id))) {
				deletedCount++;
				return { ...run, status: 'deleted' as const, deletedAt: now };
			}
			return run;
		});
		writeTravel(state);
		return { deleted: true, deletedCount };
	},
};

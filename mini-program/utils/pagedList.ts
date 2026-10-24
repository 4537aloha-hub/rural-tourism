import { reactive } from 'vue';
import { isRequestCancelled } from './requestContext';

export interface ListPage<T> {
	items: T[];
	total: number;
}
export interface VillageQuery {
	keyword?: string;
	tagId?: number;
}

// 仅维护单个页面的分页上下文；不缓存、合并或自动重试网络请求。
export function createPagedList<T extends { id: number }>(
	fetchPage: (page: number, pageSize: number, query: VillageQuery) => Promise<ListPage<T>>,
	pageSize = 12,
	append = true,
) {
	const state = reactive({
		items: [] as T[],
		page: 0,
		total: 0,
		loading: false,
		error: '',
		initialized: false,
		receivedAt: 0,
		hasMore: false,
	});
	let generation = 0;
	let active = true;
	let query: VillageQuery = {};
	let failedPage = 1;
	async function requestPage(page: number, run: number, replace: boolean) {
		if (!active) return;
		state.loading = true;
		state.error = '';
		failedPage = page;
		try {
			const result = await fetchPage(page, pageSize, { ...query });
			if (run !== generation || !active) return;
			if (!result.items.length && (page - 1) * pageSize < result.total)
				throw new Error('乡村资料已变化，请刷新列表后重试');
			const previous = replace ? [] : (state.items as T[]);
			const unique = new Map(previous.map((item) => [item.id, item]));
			for (const item of result.items) if (!unique.has(item.id)) unique.set(item.id, item);
			state.items = [...unique.values()] as typeof state.items;
			state.page = page;
			state.total = result.total;
			state.hasMore = page * pageSize < result.total;
			state.initialized = true;
			if (replace || !state.receivedAt) state.receivedAt = Date.now();
		} catch (cause) {
			if (run === generation && active && !isRequestCancelled(cause))
				state.error = cause instanceof Error ? cause.message : '列表暂时无法加载';
		} finally {
			if (run === generation && active) state.loading = false;
		}
	}
	return {
		state,
		pause() {
			active = false;
			generation++;
			state.loading = false;
		},
		resume() {
			active = true;
		},
		invalidate() {
			++generation;
			state.items = [];
			state.error = '';
			state.hasMore = false;
			state.total = 0;
			state.initialized = false;
			state.loading = true;
		},
		reset(nextQuery: VillageQuery = {}) {
			query = { ...nextQuery };
			const run = ++generation;
			state.items = [];
			state.page = 0;
			state.total = 0;
			state.hasMore = false;
			state.initialized = false;
			return requestPage(1, run, true);
		},
		next() {
			if (state.loading || state.error || !state.hasMore) return;
			return requestPage(state.page + 1, generation, !append);
		},
		retry() {
			if (state.loading || !state.error) return;
			return requestPage(failedPage, generation, failedPage === 1 || !append);
		},
		previous() {
			if (state.loading || state.page <= 1) return;
			return requestPage(state.page - 1, generation, true);
		},
	};
}

export function uniqueLocated<
	T extends { id: number; coordinates: { longitude: number; latitude: number } | null },
>(items: T[]) {
	return [
		...new Map(
			items
				.filter((item) => {
					const c = item.coordinates;
					return (
						c !== null &&
						Number.isFinite(c.longitude) &&
						Number.isFinite(c.latitude) &&
						Math.abs(c.longitude) <= 180 &&
						Math.abs(c.latitude) <= 90 &&
						!(c.longitude === 0 && c.latitude === 0)
					);
				})
				.map((item) => [item.id, item]),
		).values(),
	];
}

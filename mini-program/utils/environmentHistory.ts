import type { EnvironmentScore } from '../types/tourism';
import { isRequestCancelled } from './requestContext';
export type EnvironmentHistoryFetcher = (
	id: number,
	page: number,
	pageSize: number,
) => Promise<{ items: EnvironmentScore[]; total: number }>;
export class EnvironmentHistoryState {
	items: EnvironmentScore[] = [];
	total = 0;
	page = 0;
	loading = false;
	error = '';
	retryRefresh = false;
	private request = 0;
	constructor(
		public villageId: number,
		public pageSize = 10,
	) {}
	get hasMore() {
		return this.items.length < this.total;
	}
	reset(id: number) {
		this.request++;
		this.villageId = id;
		this.items = [];
		this.total = 0;
		this.page = 0;
		this.loading = false;
		this.error = '';
		this.retryRefresh = false;
	}
	async load(fetcher: EnvironmentHistoryFetcher, refresh = false) {
		if (this.loading) return;
		const request = ++this.request,
			id = this.villageId,
			page = refresh ? 1 : this.page + 1;
		this.loading = true;
		this.error = '';
		try {
			const result = await fetcher(id, page, this.pageSize);
			if (
				!result ||
				!Array.isArray(result.items) ||
				!Number.isInteger(result.total) ||
				result.total < 0 ||
				result.items.length > this.pageSize ||
				result.total < result.items.length ||
				result.items.some(
					(record) =>
						!record ||
						typeof record !== 'object' ||
						!record.scores ||
						typeof record.scores !== 'object' ||
						Array.isArray(record.scores) ||
						(record.id !== undefined &&
							(!Number.isInteger(record.id) || record.id <= 0)),
				) ||
				(!result.items.length && (page - 1) * this.pageSize < result.total)
			)
				throw new Error('评价历史数据不完整，请刷新重试');
			if (request !== this.request) return;
			const ids = result.items
				.filter((record) => record.id !== undefined)
				.map((record) => record.id);
			if (new Set(ids).size !== ids.length)
				throw new Error('评价历史包含重复记录，请刷新重试');
			const loaded = refresh ? [] : this.items;
			const additions = result.items.filter(
				(record) => record.id === undefined || !loaded.some((old) => old.id === record.id),
			);
			if (this.page > 0 && !refresh && !additions.length && result.items.length)
				throw new Error('评价记录已变化，请刷新历史');
			if (
				loaded.length + additions.length > result.total ||
				(result.items.length < this.pageSize &&
					loaded.length + additions.length < result.total)
			)
				throw new Error('评价历史数据不完整或已变化，请刷新重试');
			this.items = [...loaded, ...additions];
			this.total = result.total;
			this.page = page;
			this.retryRefresh = false;
		} catch (error) {
			if (request === this.request && !isRequestCancelled(error)) {
				this.error = error instanceof Error ? error.message : '评价历史暂时无法加载';
				this.retryRefresh = refresh;
			}
		} finally {
			if (request === this.request) this.loading = false;
		}
	}
}

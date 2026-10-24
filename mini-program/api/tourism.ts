import { DEMO_VILLAGES } from '../mock/villages';
import { recommendDemo } from '../mock/recommendation';
import { request } from '../utils/request';
import type {
	EnvironmentScore,
	Preferences,
	RecommendationResponse,
	SortMode,
	Village,
} from '../types/tourism';
import { DATA_SOURCE } from './runtime';
import { readTravel, writeTravel, nextLocalId } from '../utils/travel-mock';
import type { ComparisonResult } from '../types/comparison';
import { assertComparisonIds } from '../utils/comparison';
import { tagNames } from '../config/tourism';
import type { VillageQuery, ListPage } from '../utils/pagedList';

export { DATA_SOURCE } from './runtime';
export const tourismApi = {
	async recommendPreview(
		preferences: Preferences,
		sort: SortMode,
		limit = 100,
	): Promise<RecommendationResponse> {
		if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('推荐数量无效');
		if (DATA_SOURCE === 'api')
			return request(
				'/recommendations',
				'POST',
				{ preferences, sort, limit },
				{ anonymous: true },
			);
		const computed = recommendDemo(DEMO_VILLAGES, preferences, sort);
		const items = computed.items.slice(0, limit);
		return {
			...computed,
			items,
			villages: DEMO_VILLAGES.filter((v) => items.some((item) => item.villageId === v.id)),
		};
	},
	async villagesPage(
		page = 1,
		pageSize = 12,
		query: VillageQuery = {},
	): Promise<ListPage<Village>> {
		if (
			!Number.isInteger(page) ||
			page < 1 ||
			page > 10000 ||
			!Number.isInteger(pageSize) ||
			pageSize < 1 ||
			pageSize > 100
		)
			throw new Error('乡村分页参数无效');
		const keyword = (query.keyword ?? '').trim().slice(0, 100);
		if (query.tagId !== undefined && (!Number.isInteger(query.tagId) || query.tagId < 1))
			throw new Error('乡村分类无效');
		if (DATA_SOURCE === 'mock') {
			const items = DEMO_VILLAGES.filter(
				(village) =>
					(!query.tagId || village.tagIds.includes(query.tagId)) &&
					(!keyword ||
						`${village.name}${village.subtitle}${tagNames(village.tagIds).join('')}`
							.toLowerCase()
							.includes(keyword.toLowerCase())),
			);
			return {
				items: items.slice((page - 1) * pageSize, page * pageSize),
				total: items.length,
			};
		}
		const result = await request<ListPage<Village>>(
			`/villages?page=${page}&pageSize=${pageSize}&keyword=${encodeURIComponent(keyword)}${query.tagId ? `&tagId=${query.tagId}` : ''}`,
		);
		if (
			!Array.isArray(result.items) ||
			!Number.isInteger(result.total) ||
			result.total < 0 ||
			result.items.length > pageSize
		)
			throw new Error('乡村列表格式不正确');
		return result;
	},
	async compare(villageIds: number[], preferences: Preferences): Promise<ComparisonResult> {
		assertComparisonIds(villageIds);
		if (DATA_SOURCE === 'api')
			return request<ComparisonResult>('/village-comparisons', 'POST', {
				villageIds,
				preferences,
			});
		// 仅调用现有演示纯算法，不调用会保存本机历史的recommend方法。
		const selected = DEMO_VILLAGES.filter((village) => villageIds.includes(village.id));
		const computed = recommendDemo(selected, preferences, 'recommended');
		return {
			preferences,
			effectiveWeights: computed.meta.effectiveWeights,
			ruleVersion: computed.meta.ruleVersion,
			generatedAt: new Date().toISOString(),
			items: villageIds.map((id) => {
				const village = selected.find((entry) => entry.id === id) ?? null;
				return {
					id,
					available: village !== null,
					village,
					recommendation: computed.items.find((entry) => entry.villageId === id) ?? null,
					resourceScorePending: false,
					updatedAt: null,
					notice: village
						? '本机演示资料，不代表真实环境或价格。'
						: '乡村不可用，请重新选择。',
				};
			}),
		};
	},
	async villages(): Promise<Village[]> {
		if (DATA_SOURCE === 'mock') return DEMO_VILLAGES;
		const villages: Village[] = [];
		for (let page = 1; page <= 10; page++) {
			const result = await request<{ items: Village[]; total: number }>(
				`/villages?page=${page}&pageSize=100`,
			);
			if (!Array.isArray(result.items) || !Number.isInteger(result.total) || result.total < 0)
				throw new Error('乡村列表格式不正确');
			villages.push(...result.items);
			if (villages.length >= result.total) return villages;
			if (!result.items.length) throw new Error('乡村资料已变化，请重新加载');
		}
		throw new Error('乡村列表超过 1000 条，请使用推荐页浏览服务端精选结果');
	},
	async village(id: number): Promise<Village> {
		if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
		if (DATA_SOURCE === 'api') return request<Village>(`/villages/${id}`);
		const village = DEMO_VILLAGES.find((item) => item.id === id);
		if (!village) throw new Error('未找到这个乡村，请返回重新选择');
		return village;
	},
	async recommend(
		preferences: Preferences,
		sort: SortMode,
		limit = 100,
	): Promise<RecommendationResponse> {
		if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('推荐数量无效');
		if (DATA_SOURCE === 'mock') {
			const computed = recommendDemo(DEMO_VILLAGES, preferences, sort);
			const items = computed.items.slice(0, limit);
			const response = {
				...computed,
				items,
				villages: DEMO_VILLAGES.filter((v) =>
					items.some((item) => item.villageId === v.id),
				),
			};
			const state = readTravel();
			state.runs = [
				JSON.parse(
					JSON.stringify({
						...response,
						id: nextLocalId(state.runs),
						createdAt: new Date().toISOString(),
						input: { preferences, sort, limit },
					}),
				),
				...state.runs,
			].slice(0, 20);
			try {
				writeTravel(state);
			} catch {
				uni.showToast({ title: '推荐已生成，本机历史保存失败', icon: 'none' });
			}
			return response;
		}
		return request<RecommendationResponse>('/recommendations', 'POST', {
			preferences,
			sort,
			limit,
		});
	},
	async environmentHistory(
		id: number,
		page = 1,
		pageSize = 10,
	): Promise<{ items: EnvironmentScore[]; total: number }> {
		if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
		if (
			!Number.isInteger(page) ||
			page < 1 ||
			page > 10000 ||
			!Number.isInteger(pageSize) ||
			pageSize < 1 ||
			pageSize > 50
		)
			throw new Error('评价历史分页参数无效');
		if (DATA_SOURCE === 'mock')
			return {
				items: page === 1 ? [(await tourismApi.village(id)).environment] : [],
				total: 1,
			};
		return request(`/villages/${id}/environment/history?page=${page}&pageSize=${pageSize}`);
	},
};

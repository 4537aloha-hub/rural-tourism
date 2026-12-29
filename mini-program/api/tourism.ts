import { request } from '../utils/request';
import type {
	EnvironmentScore,
	Preferences,
	RecommendationResponse,
	SortMode,
	Village,
} from '../types/tourism';
import { DATA_SOURCE } from './runtime';
import { readTravel, writeTravel, nextLocalId } from '../utils/travel-storage';
import type { ComparisonResult } from '../types/comparison';
import type { EcoExperienceResponse, EcoThemeTourResponse } from '../types/ecoExperience';
import { assertComparisonIds } from '../utils/comparison';
import type { Cancellation } from '../utils/requestContext';
import { tagNames } from '../config/tourism';
import type { VillageQuery, ListPage } from '../utils/pagedList';

async function loadMockTourism() {
	const [{ DEMO_VILLAGES }, { recommendDemo }] = await Promise.all([
		import('../mock/villages'),
		import('../mock/recommendation'),
	]);
	return { DEMO_VILLAGES, recommendDemo };
}

export { DATA_SOURCE, RUI06_PARTIAL_PREVIEW } from './runtime';
export const tourismApi = {
	async ecoExperiences(
		id: number,
		options: { signal?: Cancellation } = {},
	): Promise<EcoExperienceResponse | null> {
		if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
		// 本机推荐资料没有 12A 的审核与证据等级，不能伪装成生态体验匹配结果。
		if (DATA_SOURCE === 'mock') return null;
		const result = await request<EcoExperienceResponse>(
			`/villages/${id}/eco-experiences?limit=3`,
			'GET',
			undefined,
			options,
		);
		if (
			!result ||
			typeof result !== 'object' ||
			result.villageId !== id ||
			!Array.isArray(result.strengths) ||
			!Array.isArray(result.recommendations)
		)
			throw new Error('生态体验数据格式不正确');
		return result;
	},
	async ecoThemeTours(
		id: number,
		options: { signal?: Cancellation } = {},
	): Promise<EcoThemeTourResponse | null> {
		if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
		// 本机推荐资料没有12A的审核与证据等级，不能拼装成生态主题游览结果。
		if (DATA_SOURCE === 'mock') return null;
		const result = await request<EcoThemeTourResponse>(
			`/villages/${id}/eco-theme-tours`,
			'GET',
			undefined,
			options,
		);
		if (
			!result ||
			typeof result !== 'object' ||
			result.villageId !== id ||
			!Array.isArray(result.recommendations) ||
			!Array.isArray(result.themes) ||
			!Array.isArray(result.limitations) ||
			result.route?.available !== false ||
			result.route?.mode !== 'ordered-stops-only' ||
			result.themes.some(
				(theme) =>
					typeof theme.id !== 'string' ||
					typeof theme.name !== 'string' ||
					!Array.isArray(theme.stations) ||
					theme.stations.some(
						(station, index) =>
							station.stationOrder !== index + 1 ||
							station.coordinates !== null ||
							station.imageUrl !== null ||
							station.locationStatus !== 'resource-coordinates-not-recorded',
					),
			)
		)
			throw new Error('生态主题游览数据格式不正确');
		return result;
	},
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
		const { DEMO_VILLAGES, recommendDemo } = await loadMockTourism();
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
			const { DEMO_VILLAGES } = await loadMockTourism();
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
		const { DEMO_VILLAGES, recommendDemo } = await loadMockTourism();
		const selected = DEMO_VILLAGES.filter((village) => villageIds.includes(village.id));
		const computed = recommendDemo(selected, preferences, 'recommended');
		return {
			preferences,
			effectiveWeights: computed.meta.effectiveWeights,
			ruleVersion: computed.meta.ruleVersion,
			generatedAt: new Date().toISOString(),
			ecoExperienceComparison: {
				status: 'demo-data',
				statusReason: '本机演示资料未连接阶段12A生态评价证据，不能比较真实生态优势。',
				preferenceNames: tagNames(preferences.tagIds),
				dimensions: [],
				villages: villageIds.map((id) => {
					const village = selected.find((entry) => entry.id === id);
					return {
						villageId: id,
						villageName: village?.name ?? `乡村${id}`,
						available: !!village,
						evaluationStatus: village
							? ('demo' as const)
							: ('missing-evaluation' as const),
						isDemo: !!village,
						recordDate: null,
						ruleVersion: null,
						evaluationEvidenceStatus: 'demo' as const,
						strengths: [],
						experiences: [],
						matchedInterests: [],
					};
				}),
				preferenceConclusion: '本机演示资料未连接生态体验证据，不判断偏好适配结果。',
				limitations: [
					'演示资料不代表真实生态监测或旅游资源核验。',
					'本机演示资料未连接阶段12A生态体验匹配服务。',
				],
			},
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
		if (DATA_SOURCE === 'mock') return (await loadMockTourism()).DEMO_VILLAGES;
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
		const { DEMO_VILLAGES } = await loadMockTourism();
		const village = DEMO_VILLAGES.find((item) => item.id === id);
		if (!village) throw new Error('未找到这个乡村，请返回重新选择');
		return village;
	},
	async recommend(
		preferences: Preferences,
		sort: SortMode,
		limit = 100,
		options: { signal?: Cancellation } = {},
	): Promise<RecommendationResponse> {
		if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('推荐数量无效');
		if (DATA_SOURCE === 'mock') {
			const { DEMO_VILLAGES, recommendDemo } = await loadMockTourism();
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
		return request<RecommendationResponse>(
			'/recommendations',
			'POST',
			{
				preferences,
				sort,
				limit,
			},
			options,
		);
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
	async submitVillageCorrection(
		id: number,
		payload: {
			fieldPath:
				| 'address'
				| 'coordinates'
				| 'averageCost'
				| 'openingHours'
				| 'season'
				| 'introduction'
				| 'status'
				| 'other';
			description: string;
			suggestedValue?: string;
		},
	): Promise<{ id: number; villageId: number; status: 'pending' }> {
		if (!Number.isInteger(id) || id <= 0) throw new Error('乡村编号无效');
		if (DATA_SOURCE === 'mock') {
			return { id: Date.now(), villageId: id, status: 'pending' };
		}
		return request(`/villages/${id}/corrections`, 'POST', {
			fieldPath: payload.fieldPath,
			description: payload.description.trim(),
			suggestedValue: (payload.suggestedValue ?? '').trim(),
		});
	},
};

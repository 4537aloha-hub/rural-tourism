 import type { EnvironmentKey, FocusKey, Preferences, ScoreKey } from '../types/tourism';

export const TAGS = [
	{ id: 1, name: '生态', symbol: '叶' },
	{ id: 2, name: '摄影', symbol: '影' },
	{ id: 3, name: '民宿', symbol: '宿' },
	{ id: 4, name: '美食', symbol: '食' },
	{ id: 5, name: '亲子', symbol: '游' },
	{ id: 6, name: '露营', symbol: '营' },
	{ id: 7, name: '采摘', symbol: '果' },
	{ id: 8, name: '垂钓', symbol: '钓' },
	{ id: 9, name: '赏花', symbol: '花' },
	{ id: 10, name: '徒步', symbol: '行' },
	{ id: 11, name: '文化', symbol: '文' },
	{ id: 12, name: '农家乐', symbol: '田' },
] as const;
export const DEFAULT_WEIGHTS: Record<ScoreKey, number> = {
	preference: 0.3,
	tourism: 0.25,
	environment: 0.2,
	transport: 0.1,
	accommodation: 0.05,
	price: 0.1,
};
export const ECO_WEIGHTS: Record<EnvironmentKey, number> = {
	air: 0.2,
	water: 0.2,
	soil: 0.15,
	ecology: 0.15,
	garbage: 0.15,
	agriculture: 0.15,
};
export const ENVIRONMENT_LABELS: Record<EnvironmentKey, string> = {
	air: '空气环境',
	water: '水环境',
	soil: '土壤环境',
	ecology: '生态资源',
	garbage: '垃圾治理',
	agriculture: '农业生态',
};
export const SCORE_LABELS: Record<ScoreKey, string> = {
	preference: '兴趣匹配',
	tourism: '旅游资源',
	environment: '生态环境',
	transport: '交通便利',
	accommodation: '住宿条件',
	price: '价格匹配',
};
export const FOCUS_ITEMS: { key: FocusKey; label: string }[] = [
	{ key: 'environment', label: '生态环境' },
	{ key: 'tourism', label: '旅游资源' },
	{ key: 'accommodation', label: '住宿条件' },
	{ key: 'transport', label: '交通便利' },
	{ key: 'price', label: '价格' },
];
export const SORT_OPTIONS: {
	value: Exclude<import('../types/tourism').SortMode, 'distance'>;
	label: string;
}[] = [
	{ value: 'recommended', label: '综合推荐' },
	{ value: 'environment', label: '生态最好' },
	{ value: 'tourism', label: '资源评分' },
	{ value: 'price', label: '价格最低' },
];
export const BUDGET_OPTIONS = [
	{ label: '不限预算', min: null, max: null },
	{ label: '300 元以下', min: 0, max: 300 },
	{ label: '300～500 元', min: 300, max: 500 },
	{ label: '500～1000 元', min: 500, max: 1000 },
	{ label: '1000 元以上', min: 1000, max: null },
];
export const DEMO_ORIGINS = [
	{ label: '杭州 · 示例出发地', longitude: 120.1551, latitude: 30.2741 },
	{ label: '湖州 · 示例出发地', longitude: 120.0868, latitude: 30.8943 },
	{ label: '丽水 · 示例出发地', longitude: 119.9229, latitude: 28.4676 },
	{ label: '绍兴 · 示例出发地', longitude: 120.5802, latitude: 30.0298 },
	{ label: '嘉兴 · 示例出发地', longitude: 120.7555, latitude: 30.7461 },
	{ label: '金华 · 示例出发地', longitude: 119.6474, latitude: 29.0791 },
];
export function defaultPreferences(): Preferences {
	return {
		tagIds: [],
		budgetMin: null,
		budgetMax: null,
		budgetMode: 'strict',
		distanceLimitKm: null,
		origin: null,
		weightMode: 'default',
		focusWeights: { environment: 4, tourism: 5, accommodation: 1, transport: 2, price: 2 },
	};
}
export function tagNames(ids: number[]) {
	return TAGS.filter((tag) => ids.includes(tag.id)).map((tag) => tag.name);
}
export function formatScore(value: number) {
	return (Math.round((value + Number.EPSILON) * 10) / 10).toFixed(1);
}

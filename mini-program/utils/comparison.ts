import { ENVIRONMENT_LABELS, tagNames } from '../config/tourism';
import type { ComparisonItem, ComparisonResult } from '../types/comparison';
import type { EnvironmentKey, Preferences, ScoreKey } from '../types/tourism';
import {
	ecologyExplanation,
	explainRecommendation,
	realVillage,
} from './recommendationExplanation';
import { costText, isDemoVillage } from './villageData';
import { validScore } from './scoreDisplay';

const keys: ScoreKey[] = [
	'preference',
	'tourism',
	'environment',
	'transport',
	'accommodation',
	'price',
];
const canonical = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(canonical)
		: value && typeof value === 'object'
			? Object.fromEntries(
					Object.entries(value)
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([key, entry]) => [key, canonical(entry)]),
				)
			: value;
export const copyComparisonPreferences = (value: Preferences): Preferences =>
	JSON.parse(JSON.stringify(value));
export function assertComparisonIds(ids: number[]) {
	if (
		ids.length < 2 ||
		ids.length > 3 ||
		new Set(ids).size !== ids.length ||
		ids.some((id) => !Number.isInteger(id) || id <= 0 || id > 2147483647)
	)
		throw new Error('请选择2～3个不同乡村进行对比');
}
export function assertComparisonResult(
	result: ComparisonResult,
	ids: number[],
	preferences: Preferences,
) {
	if (
		!result ||
		!Array.isArray(result.items) ||
		result.items.length !== ids.length ||
		new Set(result.items.map((item) => item.id)).size !== ids.length ||
		result.items.some((item) => !ids.includes(item.id)) ||
		JSON.stringify(canonical(result.preferences)) !== JSON.stringify(canonical(preferences))
	)
		throw new Error('对比数据为空、不完整或偏好上下文不一致，请重新加载');
	const eco = result.ecoExperienceComparison;
	const ecoStatuses = new Set([
		'comparable',
		'insufficient-data',
		'demo-data',
		'evaluation-version-mismatch',
		'evaluation-date-mismatch',
	]);
	if (
		!eco ||
		!ecoStatuses.has(eco.status) ||
		typeof eco.statusReason !== 'string' ||
		typeof eco.preferenceConclusion !== 'string' ||
		!Array.isArray(eco.dimensions) ||
		!Array.isArray(eco.villages) ||
		!Array.isArray(eco.limitations) ||
		eco.villages.length !== ids.length ||
		new Set(eco.villages.map((item) => item.villageId)).size !== ids.length ||
		eco.villages.some((item) => !ids.includes(item.villageId)) ||
		eco.villages.some(
			(item) =>
				typeof item.available !== 'boolean' ||
				!Array.isArray(item.strengths) ||
				!Array.isArray(item.experiences) ||
				!Array.isArray(item.matchedInterests),
		) ||
		(eco.status !== 'comparable' && eco.dimensions.length > 0) ||
		eco.dimensions.some(
			(row) =>
				!Array.isArray(row.values) ||
				row.values.length !== eco.villages.filter((item) => item.available).length ||
				row.values.some(
					(value) =>
						!Number.isFinite(value.score) || value.score < 0 || value.score > 100,
				),
		)
	)
		throw new Error('生态体验对比资料不完整或不具备可比性，请重新加载');
	if (
		!keys.every(
			(key) =>
				typeof result.effectiveWeights?.[key] === 'number' &&
				Number.isFinite(result.effectiveWeights[key]) &&
				result.effectiveWeights[key] >= 0 &&
				result.effectiveWeights[key] <= 1,
		)
	)
		throw new Error('对比权重信息不完整，请重新加载');
	for (const item of result.items) {
		if (
			typeof item.available !== 'boolean' ||
			(item.available && item.village?.id !== item.id) ||
			(!item.available && (item.village !== null || item.recommendation !== null))
		)
			throw new Error('乡村对比资料不匹配，请重新加载');
		if (
			item.recommendation &&
			(item.recommendation.villageId !== item.id ||
				!keys.every(
					(key) =>
						item.recommendation!.scoreBreakdown?.[key]?.weight ===
						result.effectiveWeights[key],
				))
		)
			throw new Error('推荐结果使用了不同的对比上下文，请重新加载');
	}
}
export const comparisonScore = validScore;
export const comparisonDate = (value: unknown) =>
	typeof value === 'string' && value
		? value.replace('T', ' ').replace('Z', '').slice(0, 19)
		: '未记录';
export function comparisonColumn(item: ComparisonItem, preferences: Preferences) {
	const village = item.village;
	const ecology = ecologyExplanation(village, item.recommendation);
	const explanation = explainRecommendation(village, item.recommendation, preferences);
	const resourceScore =
		!village || item.resourceScorePending
			? null
			: comparisonScore(village.resourceEvaluation?.totalScore ?? village.tourismScore);
	const ecoRows = (Object.entries(ENVIRONMENT_LABELS) as [EnvironmentKey, string][]).map(
		([key, label]) => ({
			key,
			label,
			score: ecology.blockedDemo
				? null
				: comparisonScore(village?.environment?.scores?.[key]),
		}),
	);
	return {
		...item,
		ecology,
		explanation,
		ecoRows,
		resourceScore,
		tags: village ? tagNames(village.tagIds ?? []).join('、') || '暂无标签' : '暂无数据',
		cost:
			typeof village?.averageCost === 'number' &&
			Number.isFinite(village.averageCost) &&
			village.averageCost >= 0
				? isDemoVillage(village)
					? `示例 · ${costText(village.averageCost)}`
					: costText(village.averageCost)
				: '暂无消费信息',
		costNote: village && isDemoVillage(village) ? '演示费用，仅供体验。' : '',
		source: !village
			? '资料不可用'
			: realVillage(village)
				? ''
				: '演示资料',
		review: village?.provenance?.reviewStatus === 'rejected' ? '来源已驳回' : '',
		resources: village
			? [
					['景点', village.scenicSpots],
					['住宿', village.homestays],
					['美食', village.foods],
				].map(
					([label, list]) =>
						`${label}：${Array.isArray(list) && list.length ? list.map((value: { name: string }) => value.name).join('、') : '暂无已录入资料'}`,
				)
			: ['暂无数据'],
	};
}

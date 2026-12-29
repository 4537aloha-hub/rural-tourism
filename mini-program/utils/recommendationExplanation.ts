import { SCORE_LABELS } from '../config/tourism';
import {
	ECO_COPY,
	ECO_KEYS,
	displayScore,
	ecologySourcePending,
	realVillage,
} from './scoreDisplay';
export { realVillage } from './scoreDisplay';
import type {
	EnvironmentKey,
	Preferences,
	Recommendation,
	ScoreKey,
	Village,
} from '../types/tourism';

const keys: ScoreKey[] = [
	'preference',
	'tourism',
	'environment',
	'transport',
	'accommodation',
	'price',
];
const environmentKeys: EnvironmentKey[] = ECO_KEYS;
const finite = (value: unknown, max = Infinity): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
const score = (value: unknown) => (finite(value, 100) ? value : null);
const strings = (value: unknown) =>
	Array.isArray(value)
		? [
				...new Set(
					value
						.filter((item): item is string => typeof item === 'string' && !!item.trim())
						.map((item) => item.trim()),
				),
			]
		: [];
export function ecologyExplanation(
	village?: Village | null,
	recommendation?: Recommendation | null,
) {
	const environment = village?.environment;
	const blockedDemo =
		!!village &&
		realVillage(village) &&
		(environment?.sourceType === 'demo' ||
			recommendation?.scoreSources?.environment?.sourceType === 'demo');
	const complete =
		environment?.status === 'complete' &&
		Array.isArray(environment.missingItems) &&
		environment.missingItems.length === 0 &&
		score(environment.totalScore) !== null &&
		environmentKeys.every((key) => score(environment.scores?.[key]) !== null);
	const value = !blockedDemo && complete ? score(environment?.totalScore) : null;
	const sourcePending =
		!!village && !!environment && !blockedDemo && ecologySourcePending(village, environment);
	return {
		blockedDemo,
		sourcePending,
		score: value,
		label:
			value === null
				? '生态数据不足'
				: `${environment?.sourceType === 'demo' ? '演示生态' : '生态'} ${displayScore(value, 1)}`,
		note: blockedDemo
			? ECO_COPY.blockedDemo
			: value === null
				? ECO_COPY.insufficient
				: environment?.sourceType === 'demo'
					? ECO_COPY.demo
					: sourcePending
						? ECO_COPY.sourcePending
						: ECO_COPY.reference,
	};
}
export function explainRecommendation(
	village?: Village | null,
	recommendation?: Recommendation | null,
	preferences?: Preferences | null,
) {
	const ecology = ecologyExplanation(village, recommendation);
	const rows = keys.map((key) => {
		const value = recommendation?.scoreBreakdown?.[key];
		const missingEcology = key === 'environment' && ecology.score === null;
		return {
			key,
			label: key === 'environment' ? '生态综合分' : SCORE_LABELS[key],
			score: missingEcology ? null : score(value?.score),
			weight: finite(value?.weight, 1) ? value.weight : null,
			contribution: missingEcology ? null : score(value?.contribution),
		};
	});
	const sourceDemo =
		!!village &&
		(!realVillage(village) ||
			village.resourceEvaluation?.sourceType === 'demo' ||
			recommendation?.scoreSources?.village?.sourceType === 'demo' ||
			recommendation?.scoreSources?.environment?.sourceType === 'demo');
	const costKnown = finite(village?.averageCost);
	const located =
		!!village?.coordinates &&
		typeof village.coordinates.longitude === 'number' &&
		Number.isFinite(village.coordinates.longitude) &&
		Math.abs(village.coordinates.longitude) <= 180 &&
		typeof village.coordinates.latitude === 'number' &&
		Number.isFinite(village.coordinates.latitude) &&
		Math.abs(village.coordinates.latitude) <= 90;
	const dimensionsKnown = rows.every(
		(row) => row.score !== null && row.weight !== null && row.contribution !== null,
	);
	const available =
		!!village &&
		recommendation?.villageId === village.id &&
		score(recommendation.totalScore) !== null &&
		ecology.score !== null &&
		costKnown &&
		located &&
		dimensionsKnown;
	const tags = strings(recommendation?.matchedTags);
	const interest = !preferences
		? '按当前综合条件匹配展示。'
		: !preferences.tagIds.length
			? '尚未设置旅行偏好，按综合条件为你推荐。'
			: tags.length
				? `符合你的兴趣偏好：${tags.join('、')}。`
				: '未命中已选标签，按生态、交通与价格等维度综合排序。';
	const budgetRange = preferences
		? `人均预算：${preferences.budgetMin === null ? '不限下限' : `¥${preferences.budgetMin}`} ～ ${preferences.budgetMax === null ? '不限上限' : `¥${preferences.budgetMax}`}`
		: '未设置预算条件';
	const budget = !costKnown
		? '人均消费信息暂未收录。'
		: !preferences
			? '按当前价格区间匹配展示。'
			: preferences.budgetMin === null && preferences.budgetMax === null
				? '未限制人均预算。'
				: `${budgetRange}。${preferences.budgetMode === 'strict' ? '严格预算会过滤范围外的乡村。' : '柔性预算会结合价格匹配度综合排序。'}`;
	const distance = finite(recommendation?.distanceKm)
		? `直线距离 ${recommendation.distanceKm} km。`
		: preferences?.origin === null
			? '未设置出发地，未计算直线距离。'
			: '暂未提供直线距离。';
	let unavailable = !village
		? '缺少乡村资料快照，无法核对推荐依据。'
		: ecology.score === null
			? ecology.note
			: !costKnown || !located
				? '费用或坐标资料不足，不能解释为有效推荐。'
				: !recommendation
					? '当前偏好下未返回该乡村推荐，可能受预算、距离或结果截取等条件影响，不推断具体原因。'
					: !dimensionsKnown
						? '推荐分项数据不完整，缺失维度未按0分补齐。'
						: '当前偏好下未返回有效推荐，不推断具体排除原因。';
	if (recommendation && village && recommendation.villageId !== village.id)
		unavailable = '推荐记录与乡村不匹配，未展示其他乡村的评分和理由。';
	const status = !village
		? 'missing-snapshot'
		: recommendation && recommendation.villageId !== village.id
			? 'mismatched-record'
			: ecology.score === null
				? 'insufficient-data'
				: !costKnown || !located
					? 'missing-required-data'
					: !recommendation
						? 'not-in-current-results'
						: !dimensionsKnown
							? 'incomplete-breakdown'
							: available
								? 'included'
								: 'unavailable';
	const statusLabel =
		status === 'included'
			? '已纳入本次推荐'
			: status === 'insufficient-data'
				? '尚未形成推荐评分'
				: status === 'missing-required-data'
					? '推荐参考信息不完整'
					: status === 'not-in-current-results'
						? '当前结果中未包含'
						: status === 'incomplete-breakdown'
							? '推荐依据不完整'
							: status === 'mismatched-record'
								? '推荐记录待核对'
								: status === 'missing-snapshot'
									? '暂无法核对推荐'
									: '推荐暂不可用';
	const summary =
		status === 'included'
			? '该乡村已纳入本次偏好匹配结果。'
			: status === 'insufficient-data'
				? '当前可用资料不足，暂无法提供可靠的推荐参考。'
				: status === 'missing-required-data'
					? '费用或位置资料不完整，暂无法提供可靠的推荐参考。'
					: status === 'not-in-current-results'
						? '本次结果未包含该乡村，可调整偏好后重新查看。'
						: status === 'incomplete-breakdown'
							? '推荐分项资料不完整，暂不展示评分结论。'
							: status === 'mismatched-record'
								? '推荐记录与当前乡村资料不匹配，暂不展示评分。'
								: status === 'missing-snapshot'
									? '缺少乡村资料快照，暂无法核对本次推荐。'
									: '暂时无法核对本次推荐依据。';
	return {
		available,
		status,
		statusLabel,
		summary,
		total: available ? score(recommendation?.totalScore) : null,
		rows,
		reasons: available ? strings(recommendation?.reasons) : [],
		badge: !village ? '资料不足' : sourceDemo ? '演示资料' : '',
		sourceNote: sourceDemo ? '演示数据仅供体验，不代表真实价格或环境。' : '',
		interest,
		budget,
		budgetRange,
		distance,
		ecology: ecology.note,
		unavailable,
		cost: costKnown
			? `${sourceDemo ? '人均费用示例' : '人均参考'} ¥${village!.averageCost}`
			: '暂无消费信息',
		resource: sourceDemo
			? '旅游资源、交通与住宿分项为演示评分。'
			: '综合旅游资源、交通便利度与住宿体验进行评价。',
	};
}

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
				: `${environment?.sourceType === 'demo' ? '演示生态' : sourcePending ? '生态参考（来源待核实）' : '生态参考'} ${displayScore(value)}`,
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
		? '未保存本次偏好上下文；兴趣匹配分仅按返回结果展示。'
		: !preferences.tagIds.length
			? '未选择旅游兴趣，后端采用中性兴趣匹配分，不表示命中了某种偏好。'
			: tags.length
				? `命中兴趣：${tags.join('、')}。匹配分及其权重由后端返回。`
				: '本次未命中所选兴趣，其他维度仍可能影响排序。';
	const budgetRange = preferences
		? `人均预算：${preferences.budgetMin === null ? '不限下限' : `¥${preferences.budgetMin}`} ～ ${preferences.budgetMax === null ? '不限上限' : `¥${preferences.budgetMax}`}`
		: '本次预算条件未保存';
	const budget = !costKnown
		? '费用待核实，不能把未知费用当免费或推断预算匹配。'
		: !preferences
			? '预算匹配上下文缺失，只展示后端价格匹配分。'
			: preferences.budgetMin === null && preferences.budgetMax === null
				? '未限制人均预算，价格匹配分仍按后端规则计算。'
				: `${budgetRange}。${preferences.budgetMode === 'strict' ? '严格预算会过滤范围外的乡村。' : '柔性预算允许保留范围外的乡村，通过价格匹配分影响推荐总分。'}`;
	const distance = finite(recommendation?.distanceKm)
		? `直线距离 ${recommendation.distanceKm} km；不是道路里程，也不代表驾车时间。`
		: preferences?.origin === null
			? '未设置出发地，未计算直线距离；未提供道路里程。'
			: '本次未提供直线距离；不估算道路里程或行程时间。';
	let unavailable = !village
		? '缺少乡村资料快照，无法核对推荐依据。'
		: ecology.score === null
			? `数据不足：${ecology.note}`
			: !costKnown || !located
				? '费用或坐标资料不足，不能解释为有效推荐。'
				: !recommendation
					? '当前偏好下未返回该乡村推荐，可能受预算、距离或结果截取等条件影响，不推断具体原因。'
					: !dimensionsKnown
						? '推荐分项数据不完整，缺失维度未按0分补齐。'
						: '当前偏好下未返回有效推荐，不推断具体排除原因。';
	if (recommendation && village && recommendation.villageId !== village.id)
		unavailable = '推荐记录与乡村不匹配，未展示其他乡村的评分和理由。';
	return {
		available,
		total: available ? score(recommendation?.totalScore) : null,
		rows,
		reasons: available ? strings(recommendation?.reasons) : [],
		badge: !village ? '资料来源不足' : sourceDemo ? '含演示资料 / 评分' : '真实乡村参考资料',
		sourceNote: sourceDemo
			? '演示数据只供体验，不代表真实价格或环境。'
			: village?.provenance?.reviewStatus === 'approved' &&
				  village.provenance.verificationStatus === 'recorded'
				? '村情来源已审核不等于生态监测认证；分数须结合各项来源理解。'
				: '来源未取得有效审核结论或未独立记录，不能视为已核实或权威资料。',
		interest,
		budget,
		budgetRange,
		distance,
		ecology: ecology.note,
		unavailable,
		cost: costKnown
			? `${sourceDemo ? '人均费用示例' : '人均参考费用'} ¥${village!.averageCost}，出行前请核实实际费用。`
			: '费用待核实',
		resource: `旅游资源、交通和住宿分项均使用后端评价${sourceDemo ? '，其中演示值不代表实际服务质量' : '，不能仅凭分数认定资料权威'}。`,
	};
}

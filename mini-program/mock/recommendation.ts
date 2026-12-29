// 仅用于阶段 1 本地演示；后端算法在阶段 3 实现。
import { DEFAULT_WEIGHTS, ECO_WEIGHTS, TAGS } from '../config/tourism';
import { distanceKm, validatePreferences } from '../utils/preferences';
export { distanceKm, validatePreferences } from '../utils/preferences';
import type {
	EnvironmentKey,
	EnvironmentScore,
	Preferences,
	RecommendationResponse,
	ScoreKey,
	SortMode,
	Village,
} from '../types/tourism';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function demoEnvironment(scores: Record<EnvironmentKey, number | null>): EnvironmentScore {
	const keys = Object.keys(ECO_WEIGHTS) as EnvironmentKey[];
	const missingItems = keys.filter(
		(key) =>
			scores[key] === null ||
			!Number.isFinite(scores[key]) ||
			Number(scores[key]) < 0 ||
			Number(scores[key]) > 100,
	);
	// 与后端一致：先消除浮点噪声，等级仍使用显示舍入之前的分数。
	const raw =
		Math.round(
			keys.reduce((sum, key) => sum + Number(scores[key]) * ECO_WEIGHTS[key], 0) * 1e10,
		) / 1e10;
	const totalScore = missingItems.length ? null : round(raw);
	const level =
		totalScore === null
			? null
			: raw >= 90
				? '优秀'
				: raw >= 80
					? '良好'
					: raw >= 70
						? '一般'
						: raw >= 60
							? '较差'
							: '差';
	return {
		scores,
		totalScore,
		level,
		status: totalScore === null ? 'insufficient-data' : 'complete',
		missingItems,
		sourceType: 'demo',
		source: '本地演示分项，非真实环境监测',
		recordDate: '2026-09-30',
		updatedAt: '2026-09-30T00:00:00Z',
		ruleVersion: 'eco-demo-v1',
	};
}
export function recommendDemo(
	villages: Village[],
	input: Preferences,
	sort: SortMode = 'recommended',
): RecommendationResponse {
	const p = validatePreferences(input);
	if (sort === 'distance' && !p.origin) throw new Error('按距离排序需要先选择出发地');
	const weights = { ...DEFAULT_WEIGHTS };
	if (p.weightMode === 'custom') {
		const sum = Object.values(p.focusWeights).reduce((total, value) => total + value, 0);
		for (const key of Object.keys(p.focusWeights) as (keyof Preferences['focusWeights'])[])
			weights[key] = (p.focusWeights[key] / sum) * 0.7;
	}
	const meta = {
		effectiveWeights: weights,
		weightMode: p.weightMode,
		ruleVersion: 'recommendation-demo-v1',
		excludedInsufficientData: 0,
		filteredBudget: 0,
		filteredDistance: 0,
	};
	const items: RecommendationResponse['items'] = [];
	for (const village of villages) {
		if (village.averageCost === null || village.coordinates === null) {
			meta.excludedInsufficientData++;
			continue;
		}
		if (village.environment.totalScore === null) {
			meta.excludedInsufficientData++;
			continue;
		}
		const gap =
			p.budgetMin !== null && village.averageCost < p.budgetMin
				? p.budgetMin - village.averageCost
				: p.budgetMax !== null && village.averageCost > p.budgetMax
					? village.averageCost - p.budgetMax
					: 0;
		if (p.budgetMode === 'strict' && gap > 0) {
			meta.filteredBudget++;
			continue;
		}
		const distance = p.origin ? distanceKm(p.origin, village.coordinates) : null;
		if (p.distanceLimitKm !== null && distance !== null && distance > p.distanceLimitKm) {
			meta.filteredDistance++;
			continue;
		}
		const matched = TAGS.filter(
			(tag) => p.tagIds.includes(tag.id) && village.tagIds.includes(tag.id),
		);
		// 演示价格衰减：偏离预算每 1 个参考预算区间扣 100 分，最低为 0。
		const scale = Math.max((p.budgetMax ?? p.budgetMin ?? 300) - (p.budgetMin ?? 0), 300);
		const scores: Record<ScoreKey, number> = {
			preference: p.tagIds.length ? (matched.length / p.tagIds.length) * 100 : 50,
			tourism: village.tourismScore,
			environment: village.environment.totalScore,
			transport: village.transportScore,
			accommodation: village.accommodationScore,
			price: Math.max(0, 100 - (gap / scale) * 100),
		};
		const keys = Object.keys(weights) as ScoreKey[];
		const scoreBreakdown = Object.fromEntries(
			keys.map((key) => [
				key,
				{
					score: round(scores[key]),
					weight: weights[key],
					contribution: round(scores[key] * weights[key]),
				},
			]),
		) as RecommendationResponse['items'][number]['scoreBreakdown'];
		const reasons = [
			matched.length
				? `符合${matched.map((tag) => tag.name).join('、')}偏好`
				: p.tagIds.length
					? '可结合生态与特色体验综合了解'
					: '尚未设置兴趣，按综合条件推荐',
		];
		if (village.environment.totalScore >= 90) reasons.push('演示生态评价优秀');
		else if (village.environment.totalScore >= 80) reasons.push('演示生态评价良好');
		reasons.push(
			gap > 0
				? '超出所选预算，已降低价格匹配分'
				: p.budgetMin === null && p.budgetMax === null
					? `人均消费参考 ¥${village.averageCost}`
					: '符合所选人均预算',
		);
		if (distance !== null) reasons.push(`距示例出发地约 ${distance.toFixed(1)} km`);
		items.push({
			villageId: village.id,
			totalScore: round(keys.reduce((sum, key) => sum + scores[key] * weights[key], 0)),
			scoreBreakdown,
			matchedTags: matched.map((tag) => tag.name),
			reasons,
			distanceKm: distance === null ? null : round(distance),
		});
	}
	const lookup = new Map(villages.map((village) => [village.id, village]));
	items.sort((a, b) => {
		const va = lookup.get(a.villageId)!,
			vb = lookup.get(b.villageId)!;
		const difference =
			sort === 'price'
				? va.averageCost! - vb.averageCost!
				: sort === 'environment'
					? Number(vb.environment.totalScore) - Number(va.environment.totalScore)
					: sort === 'tourism'
						? vb.tourismScore - va.tourismScore
						: sort === 'distance'
							? Number(a.distanceKm) - Number(b.distanceKm)
							: b.totalScore - a.totalScore;
		return difference || a.villageId - b.villageId;
	});
	return { items, meta };
}

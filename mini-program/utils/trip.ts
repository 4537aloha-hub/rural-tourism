import type { Village, Recommendation } from '../types/tourism';
import type { Activity, TripDay, TripPreview } from '../types/travel';
import type { TripInput } from '../types/travel';
import { validatePreferences } from '../mock/recommendation';
export function validateTripInput(value: TripInput): TripInput {
	const input = { ...value, preferences: validatePreferences(value.preferences) },
		today = new Date().toISOString().slice(0, 10),
		date = new Date(input.startDate + 'T00:00:00Z'),
		latest = new Date();
	latest.setUTCDate(latest.getUTCDate() + 365);
	if (
		!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ||
		!Number.isFinite(date.getTime()) ||
		date.toISOString().slice(0, 10) !== input.startDate ||
		input.startDate < today ||
		input.startDate > latest.toISOString().slice(0, 10) ||
		!Number.isInteger(input.days) ||
		input.days < 1 ||
		input.days > 7 ||
		!Number.isInteger(input.peopleCount) ||
		input.peopleCount < 1 ||
		input.peopleCount > 20 ||
		!Number.isFinite(input.totalBudget) ||
		input.totalBudget <= 0 ||
		input.totalBudget > 9999999.99 ||
		Math.abs(input.totalBudget * 100 - Math.round(input.totalBudget * 100)) > 0.0001
	)
		throw new Error(
			'请输入有效日期（今天起365天内）、1～7天、1～20人和正数预算（最多两位小数）',
		);
	return input;
}
export const TRIP_RULE_VERSION = 'demo-trip-budget-greedy-v1';
export const TRIP_NOTICE =
	'规则生成的参考行程，不是最优路线或预订。费用按乡村人均参考费用×人数估算，交通、额外活动和实际开放情况须另行核实。';
export function calculateTrip(
	villages: Village[],
	recommendations: Recommendation[],
	activities: Activity[],
	value: TripInput,
): TripPreview {
	const input = validateTripInput(value),
		byId = new Map(villages.map((v) => [v.id, v]));
	const seen = new Set<number>();
	const candidates = recommendations
		.flatMap((r) => {
			if (
				seen.has(r.villageId) ||
				!Number.isFinite(r.totalScore) ||
				r.totalScore < 0 ||
				r.totalScore > 100
			)
				return [];
			seen.add(r.villageId);
			const village = byId.get(r.villageId);
			return village &&
				village.averageCost !== null &&
				Number.isFinite(village.averageCost) &&
				village.averageCost >= 0
				? [
						{
							village,
							score: r.totalScore,
							cost: Math.round(village.averageCost * 100) * input.peopleCount,
						},
					]
				: [];
		})
		.sort((a, b) => b.score - a.score || a.village.id - b.village.id);
	const budget = Math.round(input.totalBudget * 100);
	const minimum =
		candidates.length >= input.days
			? candidates
					.map((v) => v.cost)
					.sort((a, b) => a - b)
					.slice(0, input.days)
					.reduce((a, b) => a + b, 0)
			: null;
	const meta = {
		availableCount: candidates.length,
		minimumEstimatedCost: minimum === null ? null : minimum / 100,
		ruleVersion: TRIP_RULE_VERSION,
	};
	if (candidates.length < input.days)
		return {
			...meta,
			plan: null,
			reasons: [
				`符合偏好且资料完整的乡村只有 ${candidates.length} 个，不足以安排 ${input.days} 个不同乡村。请调整天数或偏好。`,
			],
		};
	if (minimum !== null && minimum > budget)
		return {
			...meta,
			plan: null,
			reasons: [
				`按 ${input.peopleCount} 人估算，满足天数至少需 ¥${(minimum / 100).toFixed(2)}，超过总预算。`,
			],
		};
	const used = new Set<number>(),
		days: TripDay[] = [];
	let remaining = budget;
	for (let day = 1; day <= input.days; day++) {
		const slots = input.days - day;
		const chosen = candidates.find(
			(c) =>
				!used.has(c.village.id) &&
				c.cost +
					candidates
						.filter((o) => !used.has(o.village.id) && o.village.id !== c.village.id)
						.map((o) => o.cost)
						.sort((a, b) => a - b)
						.slice(0, slots)
						.reduce((a, b) => a + b, 0) <=
					remaining,
		)!;
		used.add(chosen.village.id);
		remaining -= chosen.cost;
		const date = new Date(`${input.startDate}T00:00:00Z`);
		date.setUTCDate(date.getUTCDate() + day - 1);
		const dateText = date.toISOString().slice(0, 10),
			v = chosen.village;
		const activity = activities.find(
			(a) =>
				a.villageId === v.id &&
				a.status === 'active' &&
				a.startDate <= dateText &&
				a.endDate >= dateText,
		);
		const schedule = [
			{
				time: '09:30',
				title: `探索${v.name}`,
				description: '自行安排交通，到达时间仅为参考。',
			},
			{
				time: '11:00',
				title: v.scenicSpots[0]?.name ?? '乡村漫步',
				description: v.scenicSpots[0]?.description ?? '根据当地实际情况选择游览内容。',
			},
			{
				time: '12:30',
				title: v.foods[0]?.name ?? '乡土午餐',
				description: '餐饮资料为参考，请自行确认营业与价格。',
			},
			{
				time: '14:00',
				title: activity?.title ?? v.scenicSpots[1]?.name ?? '自由探索',
				description: activity
					? '活动日期匹配，是否举办、费用和名额须向主办方核实。'
					: '根据体力与天气调整，不保证开放或通行。',
			},
			{
				time: '17:30',
				title:
					day < input.days ? (v.homestays[0]?.name ?? '自行安排住宿') : '返程或自由安排',
				description: '自行核实住宿或返程交通；本系统不提供预订。',
			},
		];
		days.push({
			day,
			date: dateText,
			village: JSON.parse(JSON.stringify(v)) as Village,
			estimatedCost: chosen.cost / 100,
			recommendationScore: chosen.score,
			schedule,
		});
	}
	return {
		...meta,
		reasons: [],
		plan: {
			input,
			days,
			estimatedCost: (budget - remaining) / 100,
			remainingBudget: remaining / 100,
			ruleVersion: TRIP_RULE_VERSION,
			notice: TRIP_NOTICE,
		},
	};
}

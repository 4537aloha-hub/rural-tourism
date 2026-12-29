import { TAGS } from '../config/tourism';
import type { Coordinates, Preferences } from '../types/tourism';

export function validatePreferences(value: unknown): Preferences {
	if (!value || typeof value !== 'object') throw new Error('偏好格式不正确');
	const p = value as Preferences;
	if (!Array.isArray(p.tagIds) || p.tagIds.some((id) => !TAGS.some((tag) => tag.id === id)))
		throw new Error('请选择有效旅游标签');
	for (const budget of [p.budgetMin, p.budgetMax])
		if (budget !== null && (!Number.isFinite(budget) || budget < 0))
			throw new Error('预算须为非负金额');
	if (p.budgetMin !== null && p.budgetMax !== null && p.budgetMin > p.budgetMax)
		throw new Error('预算下限不能高于上限');
	if (!['strict', 'soft'].includes(p.budgetMode) || !['default', 'custom'].includes(p.weightMode))
		throw new Error('偏好模式无效');
	if (
		p.distanceLimitKm !== null &&
		(!Number.isFinite(p.distanceLimitKm) || p.distanceLimitKm <= 0)
	)
		throw new Error('出行距离须大于 0');
	if (
		p.origin !== null &&
		(typeof p.origin !== 'object' ||
			!Number.isFinite(p.origin.longitude) ||
			!Number.isFinite(p.origin.latitude) ||
			Math.abs(p.origin.longitude) > 180 ||
			Math.abs(p.origin.latitude) > 90)
	)
		throw new Error('出发地坐标无效');
	if (p.distanceLimitKm !== null && p.origin === null)
		throw new Error('请先选择示例出发地，或将距离设为不限');
	const keys = ['environment', 'tourism', 'transport', 'accommodation', 'price'] as const;
	if (
		!p.focusWeights ||
		keys.some(
			(key) =>
				!Number.isFinite(p.focusWeights[key]) ||
				p.focusWeights[key] < 0 ||
				p.focusWeights[key] > 5,
		)
	)
		throw new Error('关注因素须在 0～5 之间');
	if (p.weightMode === 'custom' && keys.every((key) => p.focusWeights[key] === 0))
		throw new Error('请至少选择一个关注因素');
	return {
		tagIds: [...new Set(p.tagIds)],
		budgetMin: p.budgetMin,
		budgetMax: p.budgetMax,
		budgetMode: p.budgetMode,
		distanceLimitKm: p.distanceLimitKm,
		origin: p.origin ? { longitude: p.origin.longitude, latitude: p.origin.latitude } : null,
		weightMode: p.weightMode,
		focusWeights: Object.fromEntries(
			keys.map((key) => [key, p.focusWeights[key]]),
		) as Preferences['focusWeights'],
	};
}

export function distanceKm(origin: Coordinates, target: Coordinates) {
	const radians = (value: number) => (value * Math.PI) / 180;
	const dLat = radians(target.latitude - origin.latitude),
		dLon = radians(target.longitude - origin.longitude);
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(radians(origin.latitude)) *
			Math.cos(radians(target.latitude)) *
			Math.sin(dLon / 2) ** 2;
	return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

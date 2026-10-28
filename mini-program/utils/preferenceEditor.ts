import { DEMO_ORIGINS, defaultPreferences } from '../config/tourism';
import type { FocusKey, Preferences } from '../types/tourism';

export function togglePreferenceTag(preferences: Preferences, id: number) {
	preferences.tagIds = preferences.tagIds.includes(id)
		? preferences.tagIds.filter((tag) => tag !== id)
		: [...preferences.tagIds, id];
}

export function setBudgetRange(preferences: Preferences, min: number | null, max: number | null) {
	preferences.budgetMin = min;
	preferences.budgetMax = max;
}

export function setDistanceLimit(preferences: Preferences, distance: number | null) {
	preferences.distanceLimitKm = distance;
}

export function setDemoOrigin(
	preferences: Preferences,
	origin: (typeof DEMO_ORIGINS)[number] | null,
) {
	preferences.origin = origin ? { longitude: origin.longitude, latitude: origin.latitude } : null;
}

export function updateFocusWeight(preferences: Preferences, key: FocusKey, value: number) {
	preferences.weightMode = 'custom';
	preferences.focusWeights[key] = value;
}

export function restoreFocusWeights(preferences: Preferences) {
	preferences.weightMode = 'default';
	preferences.focusWeights = { ...defaultPreferences().focusWeights };
}

export function resetPreferences(preferences: Preferences) {
	Object.assign(preferences, defaultPreferences());
}

export function demoOriginLabel(origin: Preferences['origin']) {
	if (!origin) return '不设出发地';
	const matching = DEMO_ORIGINS.find(
		(candidate) =>
			candidate.longitude === origin.longitude && candidate.latitude === origin.latitude,
	);
	return matching?.label ?? '自定义坐标（非实时定位）';
}

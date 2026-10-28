import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_ORIGINS, defaultPreferences } from '../config/tourism';
import { validatePreferences } from '../mock/recommendation';
import {
	demoOriginLabel,
	restoreFocusWeights,
	resetPreferences,
	setBudgetRange,
	setDemoOrigin,
	setDistanceLimit,
	togglePreferenceTag,
	updateFocusWeight,
} from '../utils/preferenceEditor';

test('preference controls preserve tag IDs and apply the selected budget range without changing mode', () => {
	const preferences = defaultPreferences();
	togglePreferenceTag(preferences, 1);
	togglePreferenceTag(preferences, 5);
	togglePreferenceTag(preferences, 1);
	assert.deepEqual(preferences.tagIds, [5]);
	setBudgetRange(preferences, 300, 500);
	assert.deepEqual(
		[preferences.budgetMin, preferences.budgetMax, preferences.budgetMode],
		[300, 500, 'strict'],
	);
	assert.deepEqual(validatePreferences(preferences).tagIds, [5]);
});

test('distance setting requires a chosen origin; example origins stay labeled and never use live location', () => {
	const preferences = defaultPreferences();
	setDistanceLimit(preferences, 20);
	assert.throws(() => validatePreferences(preferences), /示例出发地/);
	setDemoOrigin(preferences, DEMO_ORIGINS[0]!);
	assert.equal(demoOriginLabel(preferences.origin), '杭州 · 示例出发地');
	assert.equal(validatePreferences(preferences).distanceLimitKm, 20);
	setDemoOrigin(preferences, null);
	assert.equal(demoOriginLabel(preferences.origin), '不设出发地');
	assert.equal(demoOriginLabel({ longitude: 121, latitude: 31 }), '自定义坐标（非实时定位）');
});

test('moving a weight slider switches to custom mode; restoring weights preserves other choices', () => {
	const preferences = defaultPreferences();
	preferences.tagIds = [3, 7];
	setBudgetRange(preferences, 300, 500);
	setDemoOrigin(preferences, DEMO_ORIGINS[1]!);
	setDistanceLimit(preferences, 50);
	updateFocusWeight(preferences, 'tourism', 2);
	assert.equal(preferences.weightMode, 'custom');
	assert.equal(preferences.focusWeights.tourism, 2);
	assert.equal(validatePreferences(preferences).focusWeights.tourism, 2);

	restoreFocusWeights(preferences);
	assert.equal(preferences.weightMode, 'default');
	assert.deepEqual(preferences.focusWeights, defaultPreferences().focusWeights);
	assert.deepEqual(preferences.tagIds, [3, 7]);
	assert.deepEqual([preferences.budgetMin, preferences.budgetMax], [300, 500]);
	assert.equal(preferences.distanceLimitKm, 50);
	assert.equal(preferences.origin?.longitude, DEMO_ORIGINS[1]!.longitude);
});

test('resetting the page returns the complete unsaved form to the existing defaults', () => {
	const preferences = defaultPreferences();
	preferences.tagIds = [1, 12];
	preferences.budgetMax = 500;
	preferences.distanceLimitKm = 20;
	preferences.origin = { ...DEMO_ORIGINS[0]! };
	preferences.weightMode = 'custom';
	resetPreferences(preferences);
	assert.deepEqual(preferences, defaultPreferences());
});

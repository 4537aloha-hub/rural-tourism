import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { DEFAULT_WEIGHTS, ECO_WEIGHTS, defaultPreferences, formatScore } from '../config/tourism';
import { DEMO_VILLAGES } from '../mock/villages';
import {
	demoEnvironment,
	distanceKm,
	recommendDemo,
	validatePreferences,
} from '../mock/recommendation';
import { useSessionStore } from '../stores/session';
import { LOCAL_STATE_KEY, loadLocalState, type StorageAdapter } from '../utils/storage';
import type { Village } from '../types/tourism';

function memoryStorage(): StorageAdapter {
	const data = new Map<string, string>();
	return {
		get: (key) => data.get(key),
		set: (key, value) => {
			data.set(key, value);
		},
	};
}
function newSession() {
	setActivePinia(createPinia());
	return useSessionStore();
}

test('demo dataset covers 10 distinct villages, broad prices, tags and incomplete ecology', () => {
	assert.equal(DEMO_VILLAGES.length, 10);
	assert.equal(new Set(DEMO_VILLAGES.map((v) => v.id)).size, 10);
	assert.ok(DEMO_VILLAGES.some((v) => v.averageCost !== null && v.averageCost < 300));
	assert.ok(DEMO_VILLAGES.some((v) => v.averageCost !== null && v.averageCost > 1000));
	assert.ok(DEMO_VILLAGES.some((v) => v.environment.totalScore === null));
	assert.ok(DEMO_VILLAGES.every((v) => v.environment.sourceType === 'demo'));
});
test('ecology respects documented formula, boundaries and missing data without filling zero', () => {
	assert.ok(Math.abs(Object.values(ECO_WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-10);
	const scores = { air: 92, water: 90, soil: 85, ecology: 94, garbage: 82, agriculture: 86 };
	assert.equal(demoEnvironment(scores).totalScore, 88.45);
	assert.equal(formatScore(75.85), '75.9');
	assert.equal(formatScore(88.45), '88.5');
	assert.equal(demoEnvironment(scores).level, '良好');
	const all = { air: 100, water: 100, soil: 100, ecology: 100, garbage: 100, agriculture: 100 };
	assert.equal(demoEnvironment(all).totalScore, 100);
	assert.equal(demoEnvironment({ ...scores, water: null }).totalScore, null);
	assert.equal(demoEnvironment({ ...scores, water: -1 }).status, 'insufficient-data');
});
test('mixed exact-90 ecology removes floating noise while genuinely below-90 remains good', () => {
	const mixed = { air: 94, water: 92, soil: 87, ecology: 92, garbage: 84, agriculture: 89 };
	assert.equal(demoEnvironment(mixed).totalScore, 90);
	assert.equal(demoEnvironment(mixed).level, '优秀');
	const below = { air: 90, water: 90, soil: 90, ecology: 90, garbage: 90, agriculture: 89.999 };
	assert.equal(demoEnvironment(below).totalScore, 90);
	assert.equal(demoEnvironment(below).level, '良好');
});
test('changing interest changes scores and reasons; missing ecology is excluded explicitly', () => {
	const family = recommendDemo(DEMO_VILLAGES, { ...defaultPreferences(), tagIds: [5, 7] });
	const hotel = recommendDemo(DEMO_VILLAGES, { ...defaultPreferences(), tagIds: [3] });
	assert.notEqual(family.items[0]?.villageId, hotel.items[0]?.villageId);
	assert.ok(family.items.some((item) => item.reasons.some((reason) => reason.includes('亲子'))));
	assert.equal(family.meta.excludedInsufficientData, 1);
	assert.ok(!family.items.some((item) => item.villageId === 10));
});
test('strict budgets filter, empty results stay empty and soft budgets lower price scores', () => {
	const preference = { ...defaultPreferences(), budgetMin: 0, budgetMax: 300 };
	const strict = recommendDemo(DEMO_VILLAGES, preference);
	assert.ok(strict.items.length > 0);
	assert.ok(
		strict.items.every((item) => {
			const village = DEMO_VILLAGES.find((v) => v.id === item.villageId);
			return village !== undefined && village.averageCost !== null && village.averageCost <= 300;
		}),
	);
	assert.equal(recommendDemo(DEMO_VILLAGES, { ...preference, budgetMax: 1 }).items.length, 0);
	const soft = recommendDemo(DEMO_VILLAGES, { ...preference, budgetMode: 'soft' });
	const expensive = soft.items.find((item) => item.villageId === 8)!;
	assert.equal(expensive.scoreBreakdown.price.score, 0);
	assert.ok(expensive.reasons.some((reason) => reason.includes('超出')));
});
test('finite distance needs explicit origin and filters using distance without changing weights', () => {
	const preference = { ...defaultPreferences(), distanceLimitKm: 20 };
	assert.throws(() => recommendDemo(DEMO_VILLAGES, preference), /出发地/);
	const origin = { longitude: 120.1551, latitude: 30.2741 };
	const result = recommendDemo(DEMO_VILLAGES, { ...preference, origin }, 'distance');
	assert.ok(result.items.length > 0);
	assert.ok(result.items.every((item) => item.distanceKm !== null && item.distanceKm <= 20));
	assert.deepEqual(result.meta.effectiveWeights, DEFAULT_WEIGHTS);
	assert.equal(distanceKm(origin, origin), 0);
});
test('unselected interests are neutral, all totals are bounded and tied results are stable', () => {
	const result = recommendDemo(DEMO_VILLAGES, defaultPreferences());
	assert.ok(Math.abs(Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-10);
	assert.ok(
		result.items.every(
			(item) =>
				item.totalScore >= 0 &&
				item.totalScore <= 100 &&
				item.scoreBreakdown.preference.score === 50,
		),
	);
	const clone = { ...DEMO_VILLAGES[0]!, id: 11 };
	const tied: Village[] = [clone, DEMO_VILLAGES[0]!];
	assert.deepEqual(
		recommendDemo(tied, defaultPreferences()).items.map((item) => item.villageId),
		[1, 11],
	);
});
test('custom weights sum to one and keep preference at 30 percent; zero and invalid values fail', () => {
	const preference = {
		...defaultPreferences(),
		weightMode: 'custom' as const,
		focusWeights: { environment: 5, tourism: 0, accommodation: 0, transport: 0, price: 0 },
	};
	const result = recommendDemo(DEMO_VILLAGES, preference);
	assert.equal(result.meta.effectiveWeights.preference, 0.3);
	assert.equal(result.meta.effectiveWeights.environment, 0.7);
	assert.throws(
		() =>
			validatePreferences({
				...preference,
				focusWeights: {
					environment: 0,
					tourism: 0,
					accommodation: 0,
					transport: 0,
					price: 0,
				},
			}),
		/至少/,
	);
	assert.throws(() => validatePreferences({ ...preference, tagIds: [999] }), /标签/);
	assert.throws(
		() => validatePreferences({ ...preference, budgetMin: 500, budgetMax: 300 }),
		/上限/,
	);
	assert.throws(
		() => validatePreferences({ ...preference, origin: { longitude: 181, latitude: 30 } }),
		/坐标/,
	);
});
test('favorites can be added and removed and preferences survive a fresh Pinia instance', () => {
	const storage = memoryStorage(),
		first = newSession();
	first.hydrate(storage);
	first.savePreferences({ ...defaultPreferences(), tagIds: [5, 7] }, storage);
	first.toggleFavorite(1, storage);
	first.toggleFavorite(2, storage);
	first.toggleFavorite(2, storage);
	const second = newSession();
	second.hydrate(storage);
	assert.deepEqual(second.favoriteIds, [1]);
	assert.deepEqual(second.preferences.tagIds, [5, 7]);
});
test('history stays recent, unique and bounded across reloads', () => {
	const storage = memoryStorage(),
		session = newSession();
	session.hydrate(storage);
	for (let id = 1; id <= 25; id++) session.recordVisit(id, storage);
	session.recordVisit(10, storage);
	const refreshed = newSession();
	refreshed.hydrate(storage);
	assert.equal(refreshed.history.length, 20);
	assert.equal(refreshed.history[0]?.villageId, 10);
	assert.equal(refreshed.history.filter((entry) => entry.villageId === 10).length, 1);
});
test('corrupt storage recovers safely, and write failures remain visible without claiming saved', async () => {
	const storage = memoryStorage();
	storage.set(LOCAL_STATE_KEY, '{');
	const loaded = loadLocalState(storage);
	assert.deepEqual(loaded.state.favoriteIds, []);
	assert.ok(loaded.warning);
	const unavailable: StorageAdapter = {
		get: () => undefined,
		set: () => {
			throw new Error('quota exceeded');
		},
	};
	const session = newSession();
	session.hydrate(unavailable);
	assert.equal(await session.toggleFavorite(1, unavailable), false);
	assert.deepEqual(session.favoriteIds, [1]);
	assert.ok(session.storageWarning.includes('仅在本次'));
});

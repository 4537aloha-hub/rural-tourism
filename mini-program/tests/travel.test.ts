import assert from 'node:assert/strict';
import test from 'node:test';
import { locate, levelColor } from '../utils/location';
import { calculateTrip, validateTripInput } from '../utils/trip';
import { DEMO_VILLAGES } from '../mock/villages';
import { recommendDemo } from '../mock/recommendation';
import { defaultPreferences } from '../config/tourism';
test('denied, unavailable and invalid location all retain a usable browsing fallback', async () => {
	for (const getter of [
		async () => {
			throw new Error('auth deny');
		},
		async () => {
			throw new Error('unavailable');
		},
		async () => ({ longitude: 181, latitude: 0 }),
	]) {
		const result = await locate(getter);
		assert.equal(result.coordinates, null);
		assert.match(result.message, /仍可浏览/);
	}
});
test('successful location is explicit and map colors follow the project five-level thresholds', async () => {
	const result = await locate(async () => ({ longitude: 120, latitude: 30 }));
	assert.deepEqual(result.coordinates, { longitude: 120, latitude: 30 });
	assert.match(result.message, /不写入账号/);
	const values = [null, 59.99, 60, 69.99, 70, 79.99, 80, 89.99, 90];
	assert.equal(new Set(values.map((value) => levelColor(value))).size, 6);
	assert.equal(levelColor(90, '良好'), levelColor(80));
	assert.equal(levelColor(60), levelColor(69.99));
	assert.equal(levelColor(70), levelColor(79.99));
	assert.equal(levelColor(80), levelColor(89.99));
});
test('local demo trip obeys budget, distinct days and rejects invalid input', () => {
	const preferences = defaultPreferences(),
		input = {
			startDate: new Date().toISOString().slice(0, 10),
			days: 3,
			peopleCount: 2,
			totalBudget: 3000,
			preferences,
		};
	const result = calculateTrip(
		DEMO_VILLAGES,
		recommendDemo(DEMO_VILLAGES, preferences, 'recommended').items,
		[],
		input,
	);
	assert.ok(result.plan);
	assert.ok(result.plan.estimatedCost <= input.totalBudget);
	assert.equal(new Set(result.plan.days.map((d) => d.village.id)).size, 3);
	assert.equal(
		calculateTrip(
			DEMO_VILLAGES,
			recommendDemo(DEMO_VILLAGES, preferences, 'recommended').items,
			[],
			{ ...input, totalBudget: 1 },
		).plan,
		null,
	);
	assert.throws(() => validateTripInput({ ...input, peopleCount: 21 }));
	assert.throws(() => validateTripInput({ ...input, startDate: '2026-02-30' }));
});

test('local recommendation history soft delete marks deletedAt and hides from queries', async () => {
	const store = new Map<string, string>();
	const host = globalThis as unknown as { uni?: unknown };
	const previous = host.uni;
	host.uni = {
		getStorageSync: (key: string) => store.get(key) ?? '',
		setStorageSync: (key: string, value: string) => store.set(key, value),
	};
	try {
		const { saveLocalRecommendationRun, readTravel } = await import('../utils/travel-mock');
		const { travelApi } = await import('../api/travel');
		const prefs = defaultPreferences();
		const r1 = recommendDemo(DEMO_VILLAGES.slice(0, 2), prefs, 'recommended');
		saveLocalRecommendationRun(r1, { preferences: prefs, sort: 'recommended', limit: 10 });
		saveLocalRecommendationRun(r1, { preferences: prefs, sort: 'recommended', limit: 10 });
		const before = await travelApi.runs(1, true);
		assert.equal(before.total, 2);
		const targetId = before.items[0]!.id;
		const res = await travelApi.deleteRun(targetId, true);
		assert.equal(res.deleted, true);
		assert.equal(res.deletedCount, 1);
		const afterOne = await travelApi.runs(1, true);
		assert.equal(afterOne.total, 1);
		await assert.rejects(() => travelApi.run(targetId, true), /不存在/);
		// 验证底层存储保留软删除记录（非硬删除）
		const persisted = readTravel().runs;
		assert.equal(persisted.length, 2);
		const softDeleted = persisted.find((item) => item.id === targetId)!;
		assert.equal(softDeleted.status, 'deleted');
		assert.ok(softDeleted.deletedAt);
		// 批量全部软删除
		const batch = await travelApi.deleteRuns(undefined, true);
		assert.equal(batch.deletedCount, 1);
		const afterAll = await travelApi.runs(1, true);
		assert.equal(afterAll.total, 0);
		assert.equal(readTravel().runs.length, 2);
	} finally {
		host.uni = previous;
	}
});

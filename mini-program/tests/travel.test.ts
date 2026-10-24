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

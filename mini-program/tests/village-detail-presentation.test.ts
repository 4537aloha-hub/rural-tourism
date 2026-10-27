import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_VILLAGES } from '../mock/villages';
import {
	coreEnvironmentRows,
	galleryEcologyTag,
	hasAverageCost,
	villageKeyFacts,
	villageResourcePreviews,
} from '../utils/villageDetailPresentation';

const fixture = () => structuredClone(DEMO_VILLAGES[0]!);

test('detail summary keeps demo ecology labeled and never promotes it as a verified eco pick', () => {
	const village = fixture();
	assert.equal(galleryEcologyTag(village), null);
	assert.equal(coreEnvironmentRows(village).length, 4);
	assert.deepEqual(
		coreEnvironmentRows(village).map((row) => row.score),
		[96, 94, 89, 94],
	);
});

test('detail summary preserves valid zero scores and omits missing dimensions instead of converting them to zero', () => {
	const village = fixture();
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	village.environment.level = null;
	village.environment.scores.air = null;
	village.environment.scores.water = 0;
	village.environment.scores.soil = 75;
	village.environment.missingItems = ['air'];
	const rows = coreEnvironmentRows(village);
	assert.deepEqual(
		rows.map((row) => [row.key, row.score]),
		[
			['water', 0],
			['soil', 75],
			['ecology', 94],
			['garbage', 86],
		],
	);
	assert.equal(galleryEcologyTag(village), null);

	for (const key of Object.keys(
		village.environment.scores,
	) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = null;
	assert.deepEqual(coreEnvironmentRows(village), []);
});

test('quick facts use available village fields and show explicit missing text instead of inventing a stay duration', () => {
	const village = fixture();
	village.tagIds = [5, 3];
	village.season = '';
	village.openingHours = '每日开放（以现场为准）';
	const facts = villageKeyFacts(village);
	assert.deepEqual(
		facts.map(({ label, value }) => [label, value]),
		[
			['推荐季节', '暂无信息'],
			['适合人群', '亲子'],
			['开放时间', '每日开放（以现场为准）'],
			['特色体验', '民宿 / 亲子'],
		],
	);
	assert.ok(facts.every((fact) => fact.key !== 'duration'));
});

test('average cost is shown only when a valid non-negative value exists; zero remains a real value', () => {
	for (const value of [null, undefined, NaN, Infinity, -1, '120'])
		assert.equal(hasAverageCost(value), false);
	assert.equal(hasAverageCost(0), true);
	assert.equal(hasAverageCost(1120), true);
});

test('resource rail returns only existing resources and preserves the index and kind used by existing detail navigation', () => {
	const village = fixture();
	const items = villageResourcePreviews(village);
	assert.equal(items.length, 4);
	assert.deepEqual(
		items.map((item) => [item.kind, item.index, item.resource.name]),
		[
			['scenic-spots', 0, village.scenicSpots[0]!.name],
			['scenic-spots', 1, village.scenicSpots[1]!.name],
			['homestays', 0, village.homestays[0]!.name],
			['foods', 0, village.foods[0]!.name],
		],
	);
	village.scenicSpots = [];
	village.homestays = [];
	village.foods = [];
	assert.deepEqual(villageResourcePreviews(village), []);
});

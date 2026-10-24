import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { useComparisonStore } from '../stores/comparison';
import { defaultPreferences } from '../config/tourism';
import type { ScoreKey } from '../types/tourism';
import { DEMO_VILLAGES } from '../mock/villages';
import { tourismApi } from '../api/tourism';
import { assertComparisonResult, comparisonColumn, comparisonScore } from '../utils/comparison';
import type { ComparisonResult } from '../types/comparison';

function fixture() {
	setActivePinia(createPinia());
	const store = useComparisonStore(),
		preferences = defaultPreferences();
	for (const village of DEMO_VILLAGES.slice(0, 2)) store.add(village, preferences);
	return { store, preferences, ids: store.entries.map((entry) => entry.id) };
}

test('2～3个选择、重复和上限、取消、清空及返回页面后的Pinia状态', () => {
	const { store, preferences } = fixture();
	assert.equal(store.canCompare, true);
	assert.match(store.add(DEMO_VILLAGES[0]!, preferences), /已在/);
	assert.equal(store.entries.length, 2);
	store.add(DEMO_VILLAGES[2]!, preferences);
	assert.equal(store.entries.length, 3);
	assert.match(store.add({ id: 999, name: '未加入的测试编号' }, preferences), /最多/);
	assert.equal(useComparisonStore().entries.length, 3);
	store.toggle(DEMO_VILLAGES[0]!, preferences);
	assert.equal(store.entries.length, 2);
	store.remove(DEMO_VILLAGES[1]!.id);
	assert.equal(store.canCompare, false);
	store.clear();
	assert.equal(store.entries.length, 0);
	assert.equal(store.preferences, null);
});

test('共同偏好为首次选择的独立快照，可统一更新，不混用后加入村庄的偏好', () => {
	const { store, preferences } = fixture();
	const original = structuredClone(preferences);
	preferences.budgetMax = 1;
	store.add(DEMO_VILLAGES[2]!, preferences);
	assert.deepEqual(JSON.parse(JSON.stringify(store.preferences)), original);
	store.usePreferences(preferences);
	preferences.budgetMax = 2;
	assert.equal(store.preferences!.budgetMax, 1);
});

test('2个和3个乡村共用后端原规则权重，演示对比不写本机推荐历史', async () => {
	const { store, preferences } = fixture();
	const host = globalThis as unknown as { uni?: unknown };
	const previous = host.uni;
	host.uni = { setStorageSync: () => assert.fail('对比不得写历史') };
	try {
		for (const count of [2, 3]) {
			if (count === 3) store.add(DEMO_VILLAGES[2]!, preferences);
			await store.load();
			assert.equal(store.error, '');
			assert.equal(store.result!.items.length, count);
			for (const item of store.result!.items) {
				assert.ok(item.recommendation);
				for (const [key, weight] of Object.entries(item.recommendation!.scoreBreakdown)) {
					assert.equal(weight.weight, store.result!.effectiveWeights[key as ScoreKey]);
				}
			}
		}
	} finally {
		host.uni = previous;
	}
});

test('NULL费用、缺失生态和真实村庄的演示生态不补0、不生成虚假推荐理由', async () => {
	const { ids, preferences } = fixture();
	const result = await tourismApi.compare(ids, preferences);
	const item = structuredClone(result.items[0]!);
	item.village!.sourceType = 'manual';
	item.village!.averageCost = null;
	const blocked = comparisonColumn(item, preferences);
	assert.equal(blocked.ecology.score, null);
	assert.ok(blocked.ecoRows.every((row) => row.score === null));
	assert.equal(blocked.explanation.total, null);
	assert.deepEqual(blocked.explanation.reasons, []);
	assert.match(blocked.cost, /待核实/);
	item.village!.environment.sourceType = 'manual';
	item.village!.environment.status = 'insufficient-data';
	item.village!.environment.totalScore = null;
	item.village!.environment.scores.air = null;
	item.recommendation = null;
	assert.equal(comparisonColumn(item, preferences).ecoRows[0]!.score, null);
	assert.equal(comparisonScore(0), 0);
	for (const value of [null, '0', NaN, Infinity, -1, 101])
		assert.equal(comparisonScore(value), null);
});

test('API失败保留选择并支持重试；不足2个不发请求', async () => {
	const { store, ids, preferences } = fixture();
	await store.load(async () => {
		throw new Error('服务不可用');
	});
	assert.match(store.error, /服务不可用/);
	assert.equal(store.entries.length, 2);
	assert.equal(store.result, null);
	await store.load(async () => tourismApi.compare(ids, preferences));
	assert.equal(store.error, '');
	assert.ok(store.result);
	store.remove(ids[0]!);
	await store.load(async () => assert.fail('不足2个不应请求'));
	assert.equal(store.result, null);
	assert.equal(store.loading, false);
});

test('空响应、不完整列表、混合偏好和混合权重被明确拒绝', async () => {
	const { store, ids, preferences } = fixture();
	const good = await tourismApi.compare(ids, preferences);
	for (const result of [
		null,
		{ ...good, items: [] },
		{ ...good, items: [good.items[0], good.items[0]] },
	]) {
		await store.load(async () => result as ComparisonResult);
		assert.ok(store.error);
		assert.equal(store.result, null);
	}
	assert.throws(
		() =>
			assertComparisonResult(
				{ ...good, preferences: { ...preferences, budgetMax: 1 } },
				ids,
				preferences,
			),
		/不一致/,
	);
	const mixed = structuredClone(good);
	mixed.items[0]!.recommendation!.scoreBreakdown.price.weight = 0.123;
	assert.throws(() => assertComparisonResult(mixed, ids, preferences), /不同的对比上下文/);
});

test('请求过程中移除或更新偏好，旧响应不得覆盖新选择', async () => {
	const { store, ids, preferences } = fixture();
	const response = await tourismApi.compare(ids, preferences);
	let finish!: (value: ComparisonResult) => void;
	const pending = store.load(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	store.remove(ids[0]!);
	finish(response);
	await pending;
	assert.equal(store.result, null);
	assert.equal(store.loading, false);
	assert.equal(store.entries.length, 1);
});

test('停用或缺失村庄保留独立空栏，其他村庄仍可比较', async () => {
	const { preferences, ids } = fixture();
	const result = await tourismApi.compare([ids[0]!, 999], preferences);
	assertComparisonResult(result, [ids[0]!, 999], preferences);
	const missing = comparisonColumn(result.items[1]!, preferences);
	assert.equal(missing.available, false);
	assert.equal(missing.resourceScore, null);
	assert.equal(missing.ecology.score, null);
	assert.equal(missing.explanation.total, null);
	assert.match(missing.source, /不可用/);
});

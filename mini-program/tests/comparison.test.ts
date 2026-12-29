import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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
			assert.equal(store.result!.ecoExperienceComparison.status, 'demo-data');
			assert.deepEqual(store.result!.ecoExperienceComparison.dimensions, []);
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
	assert.equal(blocked.cost, '暂无消费信息');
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
	const invalidEco = structuredClone(good);
	invalidEco.ecoExperienceComparison.status = 'winner' as never;
	assert.throws(() => assertComparisonResult(invalidEco, ids, preferences), /生态体验对比/);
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

test('对比功能UI与交互动线重构：入口、悬浮条、详情清理、进度条对比与无后台废话文案', () => {
	const root = fileURLToPath(new URL('../', import.meta.url));
	const listPage = readFileSync(root + '/pages-sub/village/list.vue', 'utf8');
	const listCard = readFileSync(root + '/components/VillageListCard.vue', 'utf8');
	const recommendCard = readFileSync(root + '/components/RecommendVillageCard.vue', 'utf8');
	const tray = readFileSync(root + '/components/ComparisonTray.vue', 'utf8');
	const detailPage = readFileSync(root + '/pages-sub/village/detail.vue', 'utf8');
	const comparePage = readFileSync(root + '/pages-sub/comparison/index.vue', 'utf8');

	// 1. 列表页卡片对比胶囊 + 底部悬浮对比条 + 详情页移除常驻大块对比卡
	assert.match(listCard, /\+ 对比/);
	assert.match(listCard, /已选/);
	assert.match(listPage, /:show-compare="true"/);
	assert.match(listPage, /<ComparisonTray\s*\/>/);
	assert.match(recommendCard, /\+ 对比/);
	assert.match(tray, /position:\s*fixed/);
	assert.match(tray, /开始对比/);
	assert.doesNotMatch(detailPage, /<ComparisonTray/);
	assert.match(detailPage, /toggleComparison/);

	// 2. 对比页极简三段式：自定义顶栏偏好胶囊 + 2列吸顶村落头卡 + 无左侧表头列/无底部对比悬浮条
	assert.match(comparePage, /乡村对比/);
	assert.match(comparePage, /偏好：/);
	assert.match(comparePage, /调整对比偏好/);
	assert.match(comparePage, /grid-template-columns:\s*1fr 1fr/);
	assert.doesNotMatch(comparePage, /axis-cell|comparison-table|<ComparisonTray|开始对比/);

	// 3. 7大核心指标 + 并列进度条 + 防折行 + 底部等宽详情栏
	assert.match(comparePage, /综合推荐总分/);
	assert.match(comparePage, /生态综合分/);
	assert.match(comparePage, /旅游资源分/);
	assert.match(comparePage, /空气环境/);
	assert.match(comparePage, /水环境/);
	assert.match(comparePage, /土壤环境/);
	assert.match(comparePage, /垃圾治理/);
	assert.match(comparePage, /justify-content:\s*space-between/);
	assert.match(comparePage, /white-space:\s*nowrap/);
	assert.match(comparePage, /font-variant-numeric:\s*tabular-nums/);
	assert.match(comparePage, /height:\s*5px/);
	assert.match(comparePage, /查看\{\{\s*col\.name\s*\}\}详情/);
	assert.match(comparePage, /#1e4d3b/i);

	// 4. 全量清理内部/废话文案与极简空白态
	assert.match(comparePage, /还未选择乡村/);
	assert.match(comparePage, /去选择/);
	assert.match(comparePage, /openVillageList\(\)/);
	assert.match(comparePage, /#f6f7f9/i);
	assert.match(comparePage, /#86909c/i);
	assert.doesNotMatch(
		comparePage,
		/图片类型待说明|评价版本不支持|来源证据不足|生态维度不可直接比较|演示资料均有标记|暂无已录入资料|资源参考评价，不等于推荐总分|保留选择顺序|刷新当前资料|统一使用当前保存偏好|本次共同对比条件|生态体验优势对比|不证明景点开放/,
	);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { locatedVillages, costText, villageImageUrls } from '../utils/villageData';
import { imageLabel } from '../utils/provenance';
import { DEMO_VILLAGES } from '../mock/villages';
import { recommendDemo } from '../mock/recommendation';
import { calculateTrip } from '../utils/trip';
import { defaultPreferences } from '../config/tourism';
test('图片缺失或异常相册不会补入演示图，只有封面时可显示已有封面', () => {
	assert.deepEqual(villageImageUrls(null, null), []);
	assert.deepEqual(villageImageUrls('', []), []);
	assert.deepEqual(villageImageUrls(undefined, {}), []);
	assert.deepEqual(villageImageUrls('/static/images/known.jpg', null), [
		'/static/images/known.jpg',
	]);
	assert.deepEqual(villageImageUrls('/static/images/known.jpg', [null, '', ' ']), [
		'/static/images/known.jpg',
	]);
});
test('相册保留图片顺序且忽略无效项，演示图片标签不冒充实景', () => {
	assert.deepEqual(
		villageImageUrls('', [
			'https://example.com/a.jpg',
			null,
			' ',
			'https://example.com/b.jpg',
			'https://example.com/a.jpg',
		]),
		['https://example.com/a.jpg', 'https://example.com/b.jpg'],
	);
	assert.match(imageLabel(undefined, 'demo'), /非实地照片/);
	assert.equal(imageLabel(undefined, 'manual'), '图片类型待说明');
});
test('缺失位置不生成地图标记，乡村资料仍可保留在列表', () => {
	const values = [{ ...DEMO_VILLAGES[0]!, coordinates: null }, DEMO_VILLAGES[1]!];
	assert.equal(values.length, 2);
	assert.deepEqual(
		locatedVillages(values).map((v) => v.id),
		[DEMO_VILLAGES[1]!.id],
	);
	assert.deepEqual(locatedVillages([values[0]!]), []);
});
test('未知费用显示待核实，已知零费用仍可显示', () => {
	assert.equal(costText(null), '费用待核实');
	assert.equal(costText(0), '¥0');
	assert.equal(costText(12.3), '¥12.3');
});
test('演示兼容路径也排除缺失费用或坐标，行程不估算未知费用', () => {
	const base = DEMO_VILLAGES[0]!,
		preference = defaultPreferences();
	const unknown = { ...base, averageCost: null };
	const result = recommendDemo([unknown, { ...base, id: 99, coordinates: null }], preference);
	assert.equal(result.items.length, 0);
	assert.equal(result.meta.excludedInsufficientData, 2);
	const preview = calculateTrip(
		[unknown],
		[{ villageId: base.id, totalScore: 90 } as never],
		[],
		{
			startDate: new Date().toISOString().slice(0, 10),
			days: 1,
			peopleCount: 1,
			totalBudget: 100,
			preferences: preference,
		},
	);
	assert.equal(preview.plan, null);
	assert.equal(preview.availableCount, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { MAP_LEVELS, MAP_PIN_ICON_PATH, mapMarkers } from '../components/map/presentation';
import { levelColor } from '../utils/location';
import { DEMO_VILLAGES } from '../mock/villages';

test('地图专用标记：原坐标、自定义定位图标、底部居中锚点与极简村名气泡', () => {
	const values = [
		{ ...structuredClone(DEMO_VILLAGES[0]!), id: 7, coordinates: null },
		{ ...structuredClone(DEMO_VILLAGES[0]!), id: 90, coordinates: { longitude: 121, latitude: 31 } },
		{ ...structuredClone(DEMO_VILLAGES[0]!), id: 8, coordinates: { longitude: 0, latitude: 0 } },
		{ ...structuredClone(DEMO_VILLAGES[0]!), id: 20, coordinates: { longitude: 122, latitude: 32 } },
	];
	values[3]!.environment.totalScore = null;
	const snapshot = structuredClone(values);
	const markers = mapMarkers(values, 90);
	assert.deepEqual(markers.map(m => m.id), [90, 20]);
	assert.deepEqual(markers.map(m => [m.longitude, m.latitude]), [[121, 31], [122, 32]]);
	assert.equal(markers[0]!.iconPath, MAP_PIN_ICON_PATH);
	assert.equal(markers[1]!.iconPath, MAP_PIN_ICON_PATH);
	assert.deepEqual(markers[0]!.anchor, { x: 0.5, y: 1 });
	assert.equal(markers[0]!.callout.display, 'ALWAYS');
	assert.equal(markers[1]!.callout.display, 'BYCLICK');
	assert.equal(markers[0]!.width, 36);
	assert.equal(markers[1]!.width, 32);
	assert.equal(markers[0]!.callout.content, values[1]!.name);
	assert.equal(markers[0]!.callout.bgColor, '#1E4D3B');
	assert.equal(markers[1]!.callout.bgColor, '#FFFFFF');
	const pinPng = readFileSync(new URL('../static/icons/map-pin.png', import.meta.url));
	assert.equal(pinPng.subarray(1, 4).toString(), 'PNG');
	assert.deepEqual(values, snapshot);
});

test('地图图例等级：六级沿用原映射，差保留红色', () => {
	assert.deepEqual(MAP_LEVELS.map(item => item.name), ['优秀', '良好', '一般', '较差', '差', '不足']);
	for (const item of MAP_LEVELS) {
		assert.equal(item.color, item.name === '不足' ? levelColor(null) : levelColor(0, item.name));
	}
});

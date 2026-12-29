import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getCapsuleBottomInset, getCustomNavMetrics } from '../utils/navigationInset';
import {
	getCitiesByProvince,
	normalizeProvinceName,
	resolveRegionFromCoordinates,
	shortProvinceLabel,
} from '../utils/regionCatalog';
import { villageFallbackCover } from '../utils/villageData';

test('getCustomNavMetrics 在刘海/挖孔屏下使导航栏垂直中线与微信胶囊严格对齐', () => {
	const host = globalThis as unknown as {
		uni?: unknown;
		wx?: unknown;
	};
	const prevUni = host.uni;
	const prevWx = host.wx;
	try {
		host.uni = {
			getWindowInfo: () => ({ statusBarHeight: 47, windowWidth: 390 }),
		};
		host.wx = {
			getMenuButtonBoundingClientRect: () => ({
				top: 51,
				height: 32,
				bottom: 83,
				left: 296,
				right: 383,
				width: 87,
			}),
		};
		const metrics = getCustomNavMetrics();
		assert.equal(metrics.statusBarHeight, 47);
		assert.equal(metrics.navBarHeight, 40); // (51 - 47) * 2 + 32
		// 导航栏垂直中线 === 胶囊垂直中线
		assert.equal(metrics.statusBarHeight + metrics.navBarHeight / 2, 51 + 32 / 2);
		assert.equal(metrics.capsuleRightGap, 390 - 296 + 8);
		// 无自定义导航栏页面（如“我的”页）顶部安全留白需完整避让胶囊底边（51 + 32 + 6 = 89px）
		assert.equal(getCapsuleBottomInset(), 89);

		// Android 挖孔屏机型（状态栏 36px，胶囊 42~74px）
		host.uni = {
			getWindowInfo: () => ({ statusBarHeight: 36, windowWidth: 412 }),
		};
		host.wx = {
			getMenuButtonBoundingClientRect: () => ({
				top: 42,
				height: 32,
				bottom: 74,
				left: 318,
				right: 405,
				width: 87,
			}),
		};
		assert.equal(getCapsuleBottomInset(), 80);

		// H5 无胶囊环境仅保留轻量安全留白
		host.uni = {
			getWindowInfo: () => ({ statusBarHeight: 0, windowWidth: 390 }),
		};
		host.wx = undefined;
		assert.equal(getCapsuleBottomInset(), 8);
	} finally {
		host.uni = prevUni;
		host.wx = prevWx;
	}
});

test('实时坐标解析所在省份并按同省筛选城市，同时按距离排序', () => {
	const zj = resolveRegionFromCoordinates({ longitude: 120.16, latitude: 30.28 });
	assert.equal(zj.province, '浙江省');
	assert.equal(zj.nearestCity.city, '杭州');
	const zjCities = getCitiesByProvince(zj.province, { longitude: 120.16, latitude: 30.28 });
	assert.equal(zjCities[0]!.city, '杭州');
	assert.ok(zjCities.every((item) => item.province === '浙江省'));

	const gd = resolveRegionFromCoordinates({ longitude: 113.27, latitude: 23.13 });
	assert.equal(gd.province, '广东省');
	assert.equal(gd.nearestCity.city, '广州');
	const gdCities = getCitiesByProvince(gd.province, { longitude: 114.06, latitude: 22.54 });
	assert.equal(gdCities[0]!.city, '深圳');
	assert.ok(gdCities.some((item) => item.city === '广州'));
	assert.ok(gdCities.every((item) => item.province === '广东省'));

	const sc = resolveRegionFromCoordinates({ longitude: 104.07, latitude: 30.57 });
	assert.equal(sc.province, '四川省');
	assert.equal(normalizeProvinceName('四川'), '四川省');
	assert.equal(shortProvinceLabel('广西壮族自治区'), '广西');

	// 优先采用原生逆地理返回的明确省份
	const explicit = resolveRegionFromCoordinates(
		{ longitude: 120.7, latitude: 31.1 },
		'江苏省',
	);
	assert.equal(explicit.province, '江苏省');
});

test('无授权封面时按乡村风貌匹配高清实景兜底图，且保留 ContentImage 防重影渲染逻辑', () => {
	assert.equal(
		villageFallbackCover({
			id: 101,
			name: '余村',
			subtitle: '竹海绿水青山生态村',
			introduction: '',
		}),
		'/static/images/tea-village.jpg',
	);
	assert.equal(
		villageFallbackCover({
			id: 102,
			name: '荻港村',
			subtitle: '桑基鱼塘水乡古村',
			introduction: '',
		}),
		'/static/images/lake-village.jpg',
	);
	assert.equal(
		villageFallbackCover({
			id: 103,
			name: '云和梯田村',
			subtitle: '高山农耕稻田风光',
			introduction: '',
		}),
		'/static/images/terrace-village.jpg',
	);

	const contentImagePath = path.resolve(__dirname, '../components/ContentImage.vue');
	const contentImageSource = fs.readFileSync(contentImagePath, 'utf8');
	assert.match(contentImageSource, /v-if="!src \|\| state === 'failed'"/);
	assert.doesNotMatch(contentImageSource, /backdrop-filter:\s*blur/i);
});

test('推荐历史与最近浏览的删除/清空按钮移入内容工具栏且 SubPageNav 具备胶囊右侧避让', () => {
	const subPageNavSource = fs.readFileSync(
		path.resolve(__dirname, '../components/SubPageNav.vue'),
		'utf8',
	);
	assert.match(subPageNavSource, /--sub-nav-capsule-gap/);
	assert.match(subPageNavSource, /capsuleRightGap/);

	for (const relativeFile of [
		'../pages-sub/recommendation/history.vue',
		'../pages-sub/history/index.vue',
		'../components/SavedVillages.vue',
	]) {
		const source = fs.readFileSync(path.resolve(__dirname, relativeFile), 'utf8');
		assert.doesNotMatch(source, /<template #right>/, `${relativeFile} 不应将操作按钮放入导航栏右侧胶囊重叠区`);
	}

	const recHistorySource = fs.readFileSync(
		path.resolve(__dirname, '../pages-sub/recommendation/history.vue'),
		'utf8',
	);
	assert.match(recHistorySource, /class="runs-toolbar"/);
	assert.match(recHistorySource, /class="runs-toolbar__action"/);

	const historySource = fs.readFileSync(
		path.resolve(__dirname, '../pages-sub/history/index.vue'),
		'utf8',
	);
	assert.match(historySource, /class="history-toolbar"/);
	assert.match(historySource, /class="history-toolbar__clear"/);

	const savedSource = fs.readFileSync(
		path.resolve(__dirname, '../components/SavedVillages.vue'),
		'utf8',
	);
	assert.match(savedSource, /class="saved-toolbar"/);
	assert.match(savedSource, /class="saved-toolbar__clear"/);
});

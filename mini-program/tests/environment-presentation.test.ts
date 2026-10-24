import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_VILLAGES } from '../mock/villages';
import {
	environmentView,
	environmentComparison,
	evidenceView,
	sourceLink,
} from '../utils/environmentPresentation';
import { EnvironmentHistoryState } from '../utils/environmentHistory';
import type { EnvironmentScore, MetricEvidence } from '../types/tourism';
import { tourismApi } from '../api/tourism';
const fixture = () => structuredClone(DEMO_VILLAGES[0]!);
const evidence = (
	verificationStatus: MetricEvidence['verificationStatus'] = 'verified',
): MetricEvidence => ({
	publisher: '内存测试机构',
	sourceUrl: 'https://example.invalid/evidence',
	materialRef: 'test-1',
	statisticalYear: 2025,
	observationDate: null,
	spatialScope: 'village',
	areaName: '测试村',
	villageId: 11,
	verificationStatus,
	verifiedOn: verificationStatus === 'verified' ? '2026-01-01' : null,
});

test('完整演示评分复用后端六维结果，标明demo，不重新计算总分', () => {
	const village = fixture(),
		before = structuredClone(village);
	village.environment.totalScore = 61.25;
	const result = environmentView(village, village.environment);
	assert.equal(result.total, 61.25);
	assert.equal(result.totalText, '61.25 / 100');
	assert.equal(result.badge, '演示数据');
	assert.equal(result.rows.length, 6);
	assert.deepEqual(
		result.rows.map((row) => row.score),
		Object.values(before.environment.scores),
	);
	assert.match(result.notice, /不代表真实环境/);
});

test('真实乡村不足和部分缺失不显示等级、零分或演示替代', () => {
	const village = fixture();
	village.sourceType = 'manual';
	const blocked = environmentView(village, village.environment);
	assert.equal(blocked.total, null);
	assert.ok(blocked.rows.every((row) => row.score === null));
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	village.environment.scores.air = null;
	village.environment.scores.water = 0;
	const missing = environmentView(village, village.environment);
	assert.equal(missing.level, '');
	assert.match(missing.notice, /暂无法形成可靠生态评分/);
	assert.equal(missing.rows[0]!.score, null);
	assert.equal(missing.rows[1]!.score, 0);
	assert.match(missing.missing, /空气/);
});

test('非法数值不截断或转0；缺原始指标不猜测，合法0保留', () => {
	const village = fixture();
	for (const value of [NaN, Infinity, -1, 101, '80', null]) {
		village.environment.scores.air = value as number | null;
		const result = environmentView(village, village.environment);
		assert.equal(result.total, null);
		assert.equal(result.rows[0]!.score, null);
	}
	assert.deepEqual(environmentView(village, village.environment).metrics, []);
	village.environment.scores.air = 0;
	assert.equal(environmentView(village, village.environment).rows[0]!.score, 0);
});

test('原始指标显示实际单位、统计年份、空间范围和待核实状态，不借用评价日期', () => {
	const village = fixture();
	village.environment.details = {
		unroundedTotal: null,
		weights: {
			air: 0.2,
			water: 0.2,
			soil: 0.15,
			ecology: 0.15,
			garbage: 0.15,
			agriculture: 0.15,
		},
		contributions: {
			air: null,
			water: null,
			soil: null,
			ecology: null,
			garbage: null,
			agriculture: null,
		},
		invalidItems: [],
		notice: '测试规则',
		metrics: {
			pm25: {
				label: 'PM2.5',
				dimension: 'air',
				unit: 'µg/m³',
				value: 0,
				score: 100,
				best: 0,
				worst: 100,
				direction: 'lower',
				state: 'valid',
			},
		},
	};
	village.environment.metricEvidence = {
		pm25: { ...evidence('pending'), spatialScope: 'county' },
	};
	const metric = environmentView(village, village.environment).metrics[0]!;
	assert.equal(metric.value, '0');
	assert.equal(metric.unit, 'µg/m³');
	assert.equal(metric.evidence.time, '2025年统计');
	assert.match(metric.evidence.scope, /县级/);
	assert.equal(metric.evidence.verification, '来源待核实');
	assert.equal(metric.evidence.trusted, false);
	assert.match(evidenceView(evidence()).verification, /非独立审核结论/);
	assert.equal(evidenceView().publisher, '未提供');
	assert.equal(evidenceView().time, '统计时间未提供');
});

test('历史规则、来源、口径或缺失不同不能生成可比趋势；同口径演示只显示记录对照', () => {
	const village = fixture(),
		record = village.environment;
	record.id = 1;
	const other = { ...structuredClone(record), id: 2 };
	assert.equal(environmentComparison(village, [record, other]).comparable, true);
	assert.match(environmentComparison(village, [record, other]).message, /演示记录/);
	for (const modified of [
		{ ...other, ruleVersion: 'other' },
		{ ...other, source: '另一来源' },
		{ ...other, status: 'insufficient-data' as const },
	]) {
		assert.equal(environmentComparison(village, [record, modified]).comparable, false);
	}
	assert.equal(environmentComparison(village, []).comparable, false);
	village.sourceType = 'manual';
	const manual = { ...record, sourceType: 'manual' as const };
	assert.equal(environmentComparison(village, [manual, { ...manual, id: 2 }]).comparable, false);
});

test('来源链接只允许无凭证HTTP(S)，不自动浏览网页', () => {
	assert.equal(
		sourceLink('https://example.invalid/report?id=1'),
		'https://example.invalid/report?id=1',
	);
	for (const value of [
		'',
		null,
		'javascript:alert(1)',
		'file:///secret',
		'https://user:pass@example.invalid/report',
		'https://example.invalid/a b',
	])
		assert.equal(sourceLink(value), '');
});

test('真实历史仅在逐指标可信且同口径时允许分数对照；年份、单位、空间范围和待审核不能混用', () => {
	const village = fixture();
	village.id = 11;
	village.address = '测试村';
	village.sourceType = 'manual';
	village.provenance = null;
	const record = village.environment;
	record.sourceType = 'manual';
	record.inputMode = 'raw';
	record.details = {
		unroundedTotal: record.totalScore,
		weights: {
			air: 0.2,
			water: 0.2,
			soil: 0.15,
			ecology: 0.15,
			garbage: 0.15,
			agriculture: 0.15,
		},
		contributions: {
			air: null,
			water: null,
			soil: null,
			ecology: null,
			garbage: null,
			agriculture: null,
		},
		invalidItems: [],
		notice: '内存夹具',
		metrics: {},
	};
	record.metricEvidence = {};
	const dimensions = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'] as const;
	const metricKeys = [
		'pm25',
		'sewageTreatmentRate',
		'soilOrganicMatter',
		'forestCoverageRate',
		'harmlessWasteTreatmentRate',
		'agriculturalFilmRecoveryRate',
	];
	for (let index = 0; index < metricKeys.length; index++) {
		const key = metricKeys[index]!,
			dimension = dimensions[index]!;
		record.details.metrics![key] = {
			label: key,
			dimension,
			unit: index === 0 ? 'µg/m³' : '%',
			value: 50,
			score: record.scores[dimension],
			best: 100,
			worst: 0,
			direction: 'higher',
			state: 'valid',
		};
		record.metricEvidence[key] = evidence();
	}
	assert.equal(environmentView(village, record).sourcePending, false);
	assert.equal(
		environmentComparison(village, [record, structuredClone(record)]).comparable,
		true,
	);
	for (const change of ['year', 'unit', 'scope', 'pending', 'village']) {
		const other = structuredClone(record);
		if (change === 'year') other.metricEvidence!.pm25!.statisticalYear = 2024;
		if (change === 'unit') other.details!.metrics!.pm25!.unit = 'other-unit';
		if (change === 'scope') other.metricEvidence!.pm25!.spatialScope = 'county';
		if (change === 'pending') other.metricEvidence!.pm25!.verificationStatus = 'pending';
		if (change === 'village') other.metricEvidence!.pm25!.villageId = 12;
		assert.equal(environmentComparison(village, [record, other]).comparable, false);
		if (['scope', 'pending', 'village'].includes(change))
			assert.equal(environmentView(village, other).sourcePending, true);
	}
});

test('无历史为空；多页按服务端顺序追加、去重并保持旧记录可展开', async () => {
	const state = new EnvironmentHistoryState(1, 2),
		record = fixture().environment;
	await state.load(async () => ({ items: [], total: 0 }));
	assert.equal(state.error, '');
	assert.equal(state.hasMore, false);
	await state.load(async (_id, page, size) => {
		assert.equal(page, 1);
		assert.equal(size, 2);
		return {
			items: [
				{ ...record, id: 3 },
				{ ...record, id: 2 },
			],
			total: 3,
		};
	}, true);
	assert.equal(state.hasMore, true);
	await state.load(async (_id, page) => {
		assert.equal(page, 2);
		return {
			items: [
				{ ...record, id: 2 },
				{ ...record, id: 1 },
			],
			total: 3,
		};
	});
	assert.deepEqual(
		state.items.map((entry) => entry.id),
		[3, 2, 1],
	);
	assert.equal(state.hasMore, false);
});

test('请求失败保留历史和页码，重试同一失败页；刷新失败重试第一页', async () => {
	const state = new EnvironmentHistoryState(1, 1),
		record = fixture().environment;
	await state.load(async () => ({ items: [{ ...record, id: 2 }], total: 2 }));
	await state.load(async () => {
		throw new Error('网络失败');
	});
	assert.equal(state.page, 1);
	assert.equal(state.loading, false);
	assert.match(state.error, /网络失败/);
	await state.load(async (_id, page) => {
		assert.equal(page, 2);
		return { items: [{ ...record, id: 1 }], total: 2 };
	});
	assert.equal(state.items.length, 2);
	await state.load(async () => {
		throw new Error('刷新失败');
	}, true);
	assert.equal(state.retryRefresh, true);
	await state.load(async (_id, page) => {
		assert.equal(page, 1);
		return { items: [{ ...record, id: 3 }], total: 1 };
	}, state.retryRefresh);
	assert.deepEqual(
		state.items.map((entry) => entry.id),
		[3],
	);
});

test('加载中避免重复请求，切换乡村丢弃旧响应，异常格式明确报错', async () => {
	const state = new EnvironmentHistoryState(1);
	let finish!: (value: { items: EnvironmentScore[]; total: number }) => void;
	const pending = state.load(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	assert.equal(state.loading, true);
	await state.load(async () => assert.fail('不得重复请求'));
	state.reset(2);
	finish({ items: [fixture().environment], total: 1 });
	await pending;
	assert.deepEqual(state.items, []);
	await state.load(async () => ({ items: [], total: 3 }));
	assert.match(state.error, /不完整/);
});

test('既有mock历史支持分页，非法页码拒绝，不生成额外历史', async () => {
	assert.equal((await tourismApi.environmentHistory(1, 1, 10)).items.length, 1);
	assert.equal((await tourismApi.environmentHistory(1, 2, 10)).items.length, 0);
	await assert.rejects(tourismApi.environmentHistory(1, 0), /分页参数/);
});

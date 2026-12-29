import assert from 'node:assert/strict';
import test from 'node:test';
import {
	displayScore,
	validScore,
	scoreBarRows,
	recordDateText,
	ruleText,
	ECO_COPY,
} from '../utils/scoreDisplay';
import {
	environmentView,
	environmentComparison,
	evidenceView,
	sourceLink,
} from '../utils/environmentPresentation';
import { ecologyExplanation, explainRecommendation } from '../utils/recommendationExplanation';
import { comparisonColumn } from '../utils/comparison';
import { EnvironmentHistoryState } from '../utils/environmentHistory';
import { DEMO_VILLAGES } from '../mock/villages';
import { recommendDemo } from '../mock/recommendation';
import { defaultPreferences } from '../config/tourism';
import type { MetricEvidence } from '../types/tourism';

const fixture = () => structuredClone(DEMO_VILLAGES[0]!);
test('0、100有效，NULL、数字字符串、NaN、Infinity和越界值不变成0或有效评分', () => {
	assert.equal(displayScore(0), '0.0');
	assert.equal(displayScore(100), '100.0');
	for (const value of [null, undefined, '0', NaN, Infinity, -1, 100.001]) {
		assert.equal(validScore(value), null);
		assert.equal(displayScore(value), '缺失');
	}
	assert.equal(displayScore(89.99985), '90.0');
	assert.equal(displayScore(0.00001), '0.0');
});

test('临界显示舍入明确标约，保留后端等级及未舍入依据，前端不重判', () => {
	const village = fixture(),
		record = village.environment;
	record.totalScore = 89.99985;
	record.level = '良好';
	record.levelExplanation = '服务器提供的等级区间说明';
	record.details = {
		unroundedTotal: 89.99985,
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
		notice: '测试',
	};
	const model = environmentView(village, record);
	assert.equal(model.totalText, '90.0 / 100');
	assert.equal(model.level, '良好');
	assert.equal(model.gradingValue, '89.99985');
	assert.equal(model.levelExplanation, record.levelExplanation);
	for (const [value, level] of [
		[0, '差'],
		[60, '较差'],
		[70, '一般'],
		[80, '良好'],
		[90, '优秀'],
		[100, '优秀'],
	] as const) {
		record.totalScore = value;
		record.level = level;
		assert.equal(environmentView(village, record).level, level);
	}
	delete record.levelExplanation;
	record.ruleVersion = 'unknown-history';
	assert.match(environmentView(village, record).levelExplanation, /未提供等级区间/);
});

test('图表缺失、非法分值和非法权重不绘制或截断，合法0及0权重保留', () => {
	const result = scoreBarRows([
		{ label: '零分', score: 0, weight: 0 },
		{ label: '缺失', score: null, weight: 0.2 },
		{ label: '非法', score: 101, weight: 0.2 },
		{ label: '坏权重', score: 100, weight: NaN },
	]);
	assert.equal(result[0]!.score, 0);
	assert.equal(result[0]!.weight, 0);
	for (const index of [1, 2]) {
		assert.equal(result[index]!.score, null);
		assert.equal(result[index]!.weight, undefined);
	}
	assert.equal(result[3]!.score, 100);
	assert.equal(result[3]!.weight, undefined);
});

test('真实来源待核实在卡片、详情、推荐与对比中口径一致，村情审核不替代指标核实', () => {
	const village = fixture();
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	const record = village.environment,
		preferences = defaultPreferences();
	const card = ecologyExplanation(village),
		detail = environmentView(village, record);
	const column = comparisonColumn(
		{
			id: village.id,
			available: true,
			village,
			recommendation: null,
			resourceScorePending: false,
			updatedAt: null,
			notice: '',
		},
		preferences,
	);
	assert.equal(card.sourcePending, true);
	assert.equal(detail.sourcePending, true);
	assert.match(card.label, /^生态 \d+\.\d$/);
	assert.doesNotMatch(card.label, /来源待核实/);
	assert.equal(card.note, ECO_COPY.sourcePending);
	assert.equal(detail.notice, card.note);
	assert.equal(column.ecology.note, card.note);
});

test('演示、数据不足和部分缺失不混淆，缺总分不出现等级区间和评级依据', () => {
	const village = fixture(),
		record = village.environment;
	assert.equal(environmentView(village, record).notice, ECO_COPY.demo);
	record.status = 'insufficient-data';
	record.totalScore = null;
	record.scores.air = null;
	record.scores.water = 0;
	const model = environmentView(village, record);
	assert.equal(model.notice, ECO_COPY.insufficient);
	assert.equal(model.level, '');
	assert.equal(model.levelExplanation, '');
	assert.equal(model.gradingValue, '');
	assert.equal(model.rows[0]!.score, null);
	assert.equal(model.rows[1]!.score, 0);
	const column = comparisonColumn(
		{
			id: village.id,
			available: true,
			village,
			recommendation: null,
			resourceScorePending: false,
			updatedAt: null,
			notice: '',
		},
		defaultPreferences(),
	);
	assert.equal(column.ecology.score, null);
	assert.equal(column.ecoRows[0]!.score, null);
});

test('推荐总分、生态总分及计入推荐的贡献保持独立，不重算数据或虚造理由', () => {
	const village = fixture(),
		preferences = defaultPreferences();
	const recommendation = structuredClone(recommendDemo([village], preferences).items[0]!);
	recommendation.totalScore = 15;
	recommendation.scoreBreakdown.environment.contribution = 3;
	recommendation.reasons = ['同一理由', '同一理由', '长文本'.repeat(300), '第三条'];
	const model = explainRecommendation(village, recommendation, preferences);
	assert.equal(model.total, 15);
	assert.notEqual(model.total, village.environment.totalScore);
	assert.equal(model.rows.find((row) => row.key === 'environment')!.label, '生态综合分');
	assert.equal(model.rows.find((row) => row.key === 'environment')!.contribution, 3);
	assert.equal(model.reasons.length, 3);
	assert.equal(model.reasons[1]!.length, 900);
});

test('真实村庄的演示分继续隔离，不生成有效排名或推荐理由', () => {
	const village = fixture();
	village.sourceType = 'manual';
	const recommendation = recommendDemo([village], defaultPreferences()).items[0] ?? null;
	assert.equal(environmentView(village, village.environment).total, null);
	assert.equal(explainRecommendation(village, recommendation).total, null);
	const column = comparisonColumn(
		{
			id: village.id,
			available: true,
			village,
			recommendation,
			resourceScorePending: false,
			updatedAt: null,
			notice: '',
		},
		defaultPreferences(),
	);
	assert.equal(column.ecology.score, null);
	assert.deepEqual(column.explanation.reasons, []);
});

test('历史0分可展示；未知日期、缺规则和不同版本均不生成趋势结论', () => {
	const village = fixture(),
		record = village.environment;
	record.totalScore = 0;
	record.scores = { air: 0, water: 0, soil: 0, ecology: 0, garbage: 0, agriculture: 0 };
	assert.equal(environmentView(village, record).totalText, '0.0 / 100');
	for (const change of [
		{ recordDate: '2026-02-30' },
		{ recordDate: '' },
		{ ruleVersion: 'unavailable' },
		{ ruleVersion: 'another-version' },
	])
		assert.equal(
			environmentComparison(village, [record, { ...record, ...change }]).comparable,
			false,
		);
	assert.equal(recordDateText('2026-02-30'), '未提供有效日期');
	assert.equal(ruleText('unavailable'), '未提供');
});

test('待核实、已驳回、有核实记录分开显示，不生成独立审核结论；不推测缺失来源链接', () => {
	const base: MetricEvidence = {
		publisher: '仅测试',
		sourceUrl: '',
		materialRef: 'test',
		statisticalYear: 2025,
		observationDate: null,
		spatialScope: 'village',
		areaName: '测试村',
		villageId: 11,
		verificationStatus: 'pending',
		verifiedOn: null,
	};
	assert.equal(evidenceView(base).verification, '来源待核实');
	assert.equal(
		evidenceView({ ...base, verificationStatus: 'rejected' }).verification,
		'来源核实未通过',
	);
	assert.match(
		evidenceView({ ...base, verificationStatus: 'verified', verifiedOn: '2026-01-01' })
			.verification,
		/非独立审核/,
	);
	assert.equal(
		evidenceView({ ...base, verificationStatus: 'verified', verifiedOn: '2026-02-30' }).trusted,
		false,
	);
	assert.equal(sourceLink(null), '');
	assert.equal(
		sourceLink('https://unreachable.invalid/report'),
		'https://unreachable.invalid/report',
		'地址格式可用不等于检测其可访问性',
	);
});

test('历史重复ID、超页大小、坏结构及中间缺页保留错误状态，不无限加载', async () => {
	const record = fixture().environment;
	for (const result of [
		{
			items: [
				{ ...record, id: 1 },
				{ ...record, id: 1 },
			],
			total: 2,
		},
		{ items: [record, record, record], total: 3 },
		{ items: [{ ...record, scores: [] }], total: 1 },
		{ items: [record], total: 3 },
	]) {
		const state = new EnvironmentHistoryState(1, 2);
		await state.load(async () => result as { items: (typeof record)[]; total: number });
		assert.ok(state.error);
		assert.equal(state.page, 0);
		assert.equal(state.loading, false);
	}
});

test('网络失败重试原页且保留合法0，随后刷新空历史显示空状态', async () => {
	const state = new EnvironmentHistoryState(1, 1),
		record = fixture().environment;
	record.totalScore = 0;
	await state.load(async () => {
		throw new Error('网络断开');
	});
	assert.match(state.error, /网络断开/);
	assert.equal(state.loading, false);
	await state.load(async (_id, page) => {
		assert.equal(page, 1);
		return { items: [record], total: 1 };
	});
	assert.equal(state.items[0]!.totalScore, 0);
	await state.load(async () => ({ items: [], total: 0 }), true);
	assert.equal(state.items.length, 0);
	assert.equal(state.error, '');
});

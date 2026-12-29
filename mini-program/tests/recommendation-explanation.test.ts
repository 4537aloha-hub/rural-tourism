import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPreferences } from '../config/tourism';
import { DEMO_VILLAGES } from '../mock/villages';
import { recommendDemo } from '../mock/recommendation';
import { ecologyExplanation, explainRecommendation } from '../utils/recommendationExplanation';
import type { Recommendation, Village } from '../types/tourism';
import type { Provenance } from '../types/provenance';

// 纯内存演示/仿真材料，不是实际村庄观测，不发送API请求。
function fixture() {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	const preferences = defaultPreferences();
	const recommendation = structuredClone(recommendDemo([village], preferences).items[0]!);
	return { village, preferences, recommendation };
}
const provenance = (reviewStatus: Provenance['reviewStatus'] = 'pending'): Provenance => ({
	kind: 'real',
	sources: [],
	verifiedOn: '2026-01-01',
	verificationNote: '仅测试',
	coordinateSystem: 'unknown',
	coordinateNote: '',
	imageType: 'unknown',
	imageCredit: '',
	imageLicense: '',
	priceNote: '',
	verificationStatus: 'recorded',
	reviewStatus,
});
function real(village: Village) {
	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.provenance = provenance();
	return village;
}

test('直接展示返回的总分、六维分数、权重和贡献，不在前端重算或改变输入', () => {
	const f = fixture();
	f.recommendation.totalScore = 70.12;
	f.recommendation.scoreBreakdown.tourism = { score: 13.4, weight: 0.17, contribution: 2.345 };
	const before = structuredClone(f);
	const result = explainRecommendation(f.village, f.recommendation, f.preferences);
	assert.equal(result.available, true);
	assert.equal(result.total, 70.12);
	assert.deepEqual(
		result.rows.find((row) => row.key === 'tourism'),
		{ key: 'tourism', label: '旅游资源', score: 13.4, weight: 0.17, contribution: 2.345 },
	);
	assert.deepEqual(f, before);
});

test('演示卡片及旧演示数据兼容，标明演示费用和生态分，不冒充实测', () => {
	const f = fixture();
	assert.equal(f.village.sourceType, 'demo');
	const result = explainRecommendation(f.village, f.recommendation);
	assert.equal(result.available, true);
	assert.match(result.badge, /演示/);
	assert.match(result.cost, /示例/);
	assert.match(result.ecology, /演示数据/);
	assert.match(ecologyExplanation(f.village).label, /演示生态/);
});

test('真实乡村生态不足时不显示推荐总分和理由，缺失维度保持NULL', () => {
	const f = fixture();
	real(f.village);
	f.village.environment.totalScore = null;
	f.village.environment.status = 'insufficient-data';
	f.village.environment.missingItems = ['air'];
	f.village.environment.scores.air = null;
	const result = explainRecommendation(f.village, f.recommendation, f.preferences);
	assert.equal(result.total, null);
	assert.deepEqual(result.reasons, []);
	assert.equal(result.rows.find((row) => row.key === 'environment')!.score, null);
	assert.equal(result.rows.find((row) => row.key === 'environment')!.contribution, null);
	assert.match(result.unavailable, /不完整/);
});

test('明确真实村情优先于demo枚举，禁止当前或推荐快照中的演示生态分混入', () => {
	const f = fixture();
	f.village.provenance = provenance();
	assert.equal(explainRecommendation(f.village, f.recommendation).available, false);
	real(f.village);
	f.recommendation.scoreSources = {
		village: { sourceType: 'manual', updatedAt: '' },
		environment: {
			sourceType: 'demo',
			source: '仿真演示分',
			updatedAt: '',
			ruleVersion: 'demo',
		},
	};
	const result = explainRecommendation(f.village, f.recommendation);
	assert.equal(result.total, null);
	assert.deepEqual(result.reasons, []);
	assert.match(result.unavailable, /演示生态评分不用于真实乡村/);
});

test('合法0分、0费用和0直线距离保留，不与缺失混淆', () => {
	const f = fixture();
	real(f.village);
	f.village.averageCost = 0;
	f.village.environment.totalScore = 0;
	for (const key of Object.keys(
		f.village.environment.scores,
	) as (keyof typeof f.village.environment.scores)[])
		f.village.environment.scores[key] = 0;
	f.recommendation.totalScore = 0;
	f.recommendation.distanceKm = 0;
	for (const row of Object.values(f.recommendation.scoreBreakdown)) {
		row.score = 0;
		row.contribution = 0;
	}
	const result = explainRecommendation(f.village, f.recommendation, f.preferences);
	assert.equal(result.available, true);
	assert.equal(result.total, 0);
	assert.match(result.cost, /¥0/);
	assert.match(result.distance, /直线距离 0 km/);
});

test('NULL、NaN、Infinity、数字字符串和越界分项不补0、不截断为有效分数', () => {
	for (const invalid of [null, NaN, Infinity, -1, 101, '80']) {
		const f = fixture();
		const item = {
			...f.recommendation,
			scoreBreakdown: {
				...f.recommendation.scoreBreakdown,
				tourism: { score: invalid, weight: 0.25, contribution: 10 },
			},
		} as unknown as Recommendation;
		const result = explainRecommendation(f.village, item);
		assert.equal(result.total, null);
		assert.deepEqual(result.reasons, []);
		assert.equal(result.rows.find((row) => row.key === 'tourism')!.score, null);
	}
});

test('未知费用/坐标、缺少乡村快照或对象不匹配不生成推荐理由', () => {
	const f = fixture();
	for (const village of [
		{ ...f.village, averageCost: null },
		{ ...f.village, coordinates: null },
	]) {
		const result = explainRecommendation(village, f.recommendation, f.preferences);
		assert.equal(result.total, null);
		assert.deepEqual(result.reasons, []);
	}
	assert.equal(explainRecommendation(null, f.recommendation).badge, '资料不足');
	const wrong = explainRecommendation(f.village, { ...f.recommendation, villageId: 999 });
	assert.equal(wrong.total, null);
	assert.match(wrong.unavailable, /不匹配/);
	assert.match(explainRecommendation(f.village, null).unavailable, /不推断具体原因/);
});

test('推荐摘要区分资料不足、未进入本次结果和分项缺失', () => {
	const f = fixture();
	const withoutEcology = structuredClone(f.village);
	withoutEcology.environment.totalScore = null;
	withoutEcology.environment.status = 'insufficient-data';
	const insufficient = explainRecommendation(withoutEcology, f.recommendation, f.preferences);
	assert.equal(insufficient.status, 'insufficient-data');
	assert.equal(insufficient.statusLabel, '尚未形成推荐评分');
	assert.match(insufficient.summary, /资料不足/);

	const notIncluded = explainRecommendation(f.village, null, f.preferences);
	assert.equal(notIncluded.status, 'not-in-current-results');
	assert.equal(notIncluded.statusLabel, '当前结果中未包含');
	assert.doesNotMatch(notIncluded.summary, /资料不足/);
	assert.match(notIncluded.summary, /调整偏好/);

	const noCost = explainRecommendation({ ...f.village, averageCost: null }, f.recommendation, f.preferences);
	assert.equal(noCost.status, 'missing-required-data');
	assert.match(noCost.summary, /费用或位置资料不完整/);
});

test('兴趣命中、中性匹配、严格/柔性预算解释来自请求上下文，不生成新评分', () => {
	const f = fixture();
	f.recommendation.matchedTags = ['生态', '生态', '  '];
	const strict = { ...f.preferences, tagIds: [1], budgetMin: 0, budgetMax: 300 };
	assert.match(
		explainRecommendation(f.village, f.recommendation, strict).interest,
		/符合你的兴趣偏好：生态/,
	);
	assert.match(explainRecommendation(f.village, f.recommendation, strict).budget, /严格预算/);
	assert.match(explainRecommendation(f.village, f.recommendation, strict).budget, /¥0/);
	assert.match(
		explainRecommendation(f.village, f.recommendation, { ...strict, budgetMode: 'soft' })
			.budget,
		/柔性预算/,
	);
	assert.match(
		explainRecommendation(f.village, f.recommendation, f.preferences).interest,
		/尚未设置旅行偏好/,
	);
	assert.match(
		explainRecommendation(f.village, f.recommendation).interest,
		/综合条件匹配展示/,
	);
});

test('长理由完整保留供展开，去重和空值安全，不依赖当前账号偏好解释历史', () => {
	const f = fixture(),
		long = '仿真长文本理由'.repeat(150);
	f.recommendation.reasons = [long, long, ' ', '预算匹配说明'];
	const saved = structuredClone({
		...f.preferences,
		budgetMax: 400,
		budgetMode: 'soft' as const,
	});
	f.preferences.budgetMax = 10;
	const result = explainRecommendation(f.village, f.recommendation, saved);
	assert.deepEqual(result.reasons, [long, '预算匹配说明']);
	assert.match(result.budget, /400/);
	assert.match(result.budget, /柔性/);
	assert.equal(explainRecommendation().total, null);
	assert.doesNotThrow(() =>
		explainRecommendation(f.village, {
			...f.recommendation,
			reasons: null,
		} as unknown as Recommendation),
	);
});

test('已上架真实乡村默认不展示冗余审核/权威免责说明', () => {
	const f = fixture();
	real(f.village);
	assert.equal(explainRecommendation(f.village, f.recommendation).sourceNote, '');
	f.village.provenance!.reviewStatus = 'approved';
	assert.equal(explainRecommendation(f.village, f.recommendation).sourceNote, '');
	f.village.provenance!.verificationStatus = 'needs-reverification';
	assert.equal(explainRecommendation(f.village, f.recommendation).sourceNote, '');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_VILLAGES } from '../mock/villages';
import { discoveryCardData } from '../utils/discoveryPresentation';

test('home card presentation keeps demo provenance explicit and uses the business ecology result', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	const card = discoveryCardData(village);

	assert.equal(card.name, village.name);
	assert.equal(card.cover, village.cover);
	assert.equal(card.coverCredit, 'AI 示意 · 非实地照片');
	assert.equal(card.location, '示例位置 · 非真实地址');
	assert.equal(card.demoNotice, '演示资料 · 不代表真实目的地信息');
	assert.deepEqual(card.tags, ['生态', '摄影', '民宿']);
	assert.deepEqual(card.ecology, {
		status: 'rated',
		score: village.environment.totalScore,
		label: '演示生态评分',
	});
	assert.equal(card.price, undefined);
});

test('home card missing image and incomplete ecology never become a fabricated zero score', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.cover = '  ';
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	village.environment.missingItems = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'];
	for (const key of Object.keys(village.environment.scores) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = null;

	const card = discoveryCardData(village);
	assert.equal(card.cover, null);
	assert.equal(card.coverCredit, undefined);
	assert.deepEqual(card.ecology, {
		status: 'missing',
		label: '暂无生态评价',
	});
	assert.equal('score' in (card.ecology ?? {}), false);
});

test('home card retains valid API score but clearly labels unverified evidence and hides unverified address', () => {
	const village = structuredClone(DEMO_VILLAGES[0]!);
	village.sourceType = 'manual';
	village.provenance = {
		...village.provenance!,
		kind: 'real',
		verificationStatus: 'unverified',
		reviewStatus: 'pending',
	};
	village.address = '未经核实的行政地址';
	village.environment.sourceType = 'manual';

	const card = discoveryCardData(village);
	assert.equal(card.location, null);
	assert.equal(card.ecology?.status, 'rated');
	assert.equal(card.ecology?.label, village.environment.level || '生态');
	assert.equal('score' in (card.ecology ?? {}) ? card.ecology.score : null, village.environment.totalScore);
	assert.equal(card.demoNotice, undefined);
});

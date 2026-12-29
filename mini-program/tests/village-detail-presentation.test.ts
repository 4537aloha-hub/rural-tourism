import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_VILLAGES } from '../mock/villages';
import {
	coreEnvironmentRows,
	galleryEcologyTag,
	hasAverageCost,
	villageEcoCardPresentation,
	villageDetailAddress,
	villageDetailFailurePresentation,
	villageKeyFacts,
	villageResourcePreviews,
} from '../utils/villageDetailPresentation';

const fixture = () => structuredClone(DEMO_VILLAGES[0]!);

test('detail failures distinguish unavailable, permission, network, and generic errors safely', () => {
	assert.deepEqual(villageDetailFailurePresentation({ status: 404 }), {
		title: '乡村暂不可用',
		text: '这条乡村可能不存在、尚未公开或已下线，请返回后重新选择。',
	});
	assert.deepEqual(villageDetailFailurePresentation({ status: 403 }), {
		title: '当前无法访问',
		text: '当前账号没有查看这条乡村的权限。',
	});
	assert.deepEqual(villageDetailFailurePresentation({ status: 0, name: 'NetworkError' }), {
		title: '网络连接失败',
		text: '暂时无法连接乡村详情服务，请检查网络后重试。',
	});
	assert.deepEqual(villageDetailFailurePresentation(new Error('数据库 host=internal')), {
		title: '暂时无法加载',
		text: '乡村详情暂时无法加载，请稍后重试。',
	});
});

test('detail summary keeps demo ecology labeled and never promotes it as a verified eco pick', () => {
	const village = fixture();
	assert.equal(galleryEcologyTag(village), null);
	assert.equal(coreEnvironmentRows(village).length, 6);
	assert.deepEqual(
		coreEnvironmentRows(village).map((row) => row.score),
		[96, 94, 89, 94, 86, 91],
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
			['agriculture', 91],
		],
	);
	assert.equal(galleryEcologyTag(village), null);

	for (const key of Object.keys(
		village.environment.scores,
	) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = null;
	assert.deepEqual(coreEnvironmentRows(village), []);
});

test('detail ecology card maps complete, partial and empty records without deriving scores', () => {
	const village = fixture();
	const complete = villageEcoCardPresentation(village);
	assert.equal(complete.status, 'complete');
	assert.equal(complete.metrics.length, 3);
	assert.equal(complete.score, village.environment.totalScore);
	assert.equal(complete.sourceLabel, '演示数据');

	village.sourceType = 'manual';
	village.environment.sourceType = 'manual';
	village.environment.status = 'insufficient-data';
	village.environment.totalScore = null;
	village.environment.level = null;
	village.environment.scores.air = null;
	const partial = villageEcoCardPresentation(village);
	assert.equal(partial.status, 'partial');
	assert.equal(partial.score, null);
	assert.equal(partial.grade, '');
	assert.equal(partial.metrics.length, 3);
	assert.match(partial.note, /不作估算/);

	for (const key of Object.keys(village.environment.scores) as (keyof typeof village.environment.scores)[])
		village.environment.scores[key] = null;
	const empty = villageEcoCardPresentation(village);
	assert.equal(empty.status, 'empty');
	assert.equal(empty.metrics.length, 0);
	assert.equal(empty.score, null);
	assert.match(empty.note, /尚未收录/);
	assert.equal(empty.note, '该乡村的生态评价资料尚未收录。');
	assert.equal(empty.sourceLabel, '');
	assert.equal(empty.detailsLabel, '查看详情');
});

test('detail page keeps a structured address visible as pending when coordinates or verification are absent', () => {
	const village = fixture();
	village.sourceType = 'manual';
	village.provenance = {
		...village.provenance!,
		kind: 'real',
		reviewStatus: 'pending',
		verificationStatus: 'unverified',
	};
	village.coordinates = null;
	village.address = '浙江省湖州市安吉县天荒坪镇余村';
	assert.deepEqual(villageDetailAddress(village), {
		text: village.address,
		status: 'pending',
	});
	village.provenance.fieldEvidence = [
		{
			fieldPath: 'address',
			verificationStatus: 'verified',
			verifiedOn: '2026-10-13',
			sourceIndexes: [0],
			reviewStatus: 'approved',
			reviewedOn: '2026-10-14',
			updatedOn: '2026-10-14',
			note: '地址字段有独立核验记录',
		},
	];
	assert.equal(villageDetailAddress(village)?.status, 'verified');
	village.provenance.fieldEvidence[0]!.verificationStatus = 'rejected';
	assert.equal(villageDetailAddress(village), null);
});

test('quick facts show only available fields and do not invent a stay duration', () => {
	const village = fixture();
	village.tagIds = [5, 3];
	village.season = '';
	village.openingHours = '每日开放（以现场为准）';
	const facts = villageKeyFacts(village);
	assert.deepEqual(
		facts.map(({ label, value }) => [label, value]),
		[
			['适合人群', '亲子家庭'],
			['开放时间', '每日开放（以现场为准）'],
			['特色体验', '民宿 / 亲子'],
		],
	);
	assert.ok(facts.every((fact) => fact.key !== 'duration'));
	const complete = fixture();
	complete.tagIds = [5, 3];
	assert.equal(villageKeyFacts(complete).length, 4);
	complete.tagIds = [];
	complete.season = '';
	complete.openingHours = '';
	assert.deepEqual(villageKeyFacts(complete), []);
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
	assert.ok(items.every((item) => item.isDemo));
	const realVillage = fixture();
	realVillage.sourceType = 'manual';
	realVillage.provenance = {
		...realVillage.provenance!,
		kind: 'real',
		reviewStatus: 'approved',
		verificationStatus: 'recorded',
	};
	for (const key of ['scenicSpots', 'homestays', 'foods'] as const)
		realVillage[key] = realVillage[key].map((resource) => ({
			...resource,
			provenance: {
				...resource.provenance!,
				kind: 'real',
				reviewStatus: 'approved',
				verificationStatus: 'recorded',
			},
		}));
	const publicResources = villageResourcePreviews(realVillage);
	assert.equal(publicResources.length, 4);
	assert.ok(publicResources.every((item) => !item.isDemo));
	realVillage.scenicSpots[0]!.provenance!.reviewStatus = 'pending';
	assert.equal(villageResourcePreviews(realVillage).length, 3);
	village.scenicSpots = [];
	village.homestays = [];
	village.foods = [];
	assert.deepEqual(villageResourcePreviews(village), []);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPreferences, type Recommendation } from '../src/types/tourism.js';
import {
  ECO_PREFERENCE_RERANK,
  rerankByEcoExperiencePreference,
} from '../src/domain/eco-experience/preferenceReranker.js';
import type { EcoExperienceResponse } from '../src/domain/eco-experience/types.js';

const tags = [
  { id: 1, name: '生态' },
  { id: 2, name: '摄影' },
  { id: 3, name: '民宿' },
  { id: 10, name: '徒步' },
];

function item(villageId: number, totalScore: number): Recommendation {
  return {
    villageId,
    totalScore,
    scoreBreakdown: {
      preference: { score: 50, weight: 0.3, contribution: 15 },
      tourism: { score: 80, weight: 0.25, contribution: 20 },
      environment: { score: 80, weight: 0.2, contribution: 16 },
      transport: { score: 80, weight: 0.1, contribution: 8 },
      accommodation: { score: 80, weight: 0.05, contribution: 4 },
      price: { score: 80, weight: 0.1, contribution: 8 },
    },
    matchedTags: [],
    reasons: ['其他既有推荐理由'],
    distanceKm: null,
    scoreSources: {
      village: { sourceType: 'manual', updatedAt: '2026-10-01T00:00:00.000Z' },
      environment: {
        sourceType: 'manual',
        source: '村级评价',
        updatedAt: '2026-10-01T00:00:00.000Z',
        ruleVersion: 'eco-project-raw-v1',
      },
    },
  };
}

function signal(
  villageId: number,
  patch: Partial<EcoExperienceResponse> = {},
): EcoExperienceResponse {
  return {
    villageId,
    evaluationStatus: 'ready',
    isDemo: false,
    evaluation: {
      id: 12,
      recordDate: '2026-10-01',
      updatedAt: '2026-10-01T00:00:00.000Z',
      sourceType: 'manual',
      source: '村级台账',
      ruleVersion: 'eco-project-raw-v1',
      evidenceStatus: 'verified',
    },
    strengths: [
      { dimension: 'water', label: '水环境', score: 92, leadOverOtherDimensions: 30 },
    ],
    recommendations: [
      {
        experienceType: { id: 'nature-photography', name: '自然观察与摄影' },
        resourceId: 1,
        resourceType: 'scenic-spots',
        resourceName: '湖畔观景台',
        relatedDimensions: [
          { dimension: 'water', label: '水环境', score: 92, leadOverOtherDimensions: 30 },
        ],
        recommendationReason: '水环境突出，且已登记湖畔观景台。',
        evidenceStatus: 'verified',
        dataSource: {
          status: 'verified',
          sources: [{ title: '资源介绍', publisher: '文旅部门', collectedOn: '2026-10-01' }],
          reviewStatus: 'approved',
        },
        availability: 'active',
        ranking: {
          matchRankScore: 91,
          factors: {
            dimensionScore: 92,
            dimensionLead: 60,
            resourceTextMatch: 70,
            evaluationEvidence: 100,
            resourceEvidence: 100,
          },
        },
      },
    ],
    resourceEvidenceSummary: {
      active: 1,
      unavailable: 0,
      verified: 1,
      demo: 0,
      unverified: 0,
      missingSource: 0,
      needsReverification: 0,
      truncated: false,
    },
    generatedAt: '2026-11-01T00:00:00.000Z',
    ...patch,
  };
}

function preference(tagIds: number[]) {
  return { ...defaultPreferences(), tagIds };
}

test('摄影兴趣只在真实摄影体验存在时小幅重排，原综合分和分项贡献保持不变', () => {
  const original = [item(1, 81.5), item(2, 82)];
  const before = structuredClone(original);
  const result = rerankByEcoExperiencePreference(
    original,
    tags,
    new Map([[1, signal(1)]]),
    { preferences: preference([2]), sort: 'recommended', limit: 10 },
  );
  assert.deepEqual(
    result.items.map((value) => value.villageId),
    [1, 2],
  );
  assert.equal(result.items[0]!.totalScore, 81.5);
  assert.deepEqual(result.items[0]!.scoreBreakdown, before[0]!.scoreBreakdown);
  assert.deepEqual(original, before);
  assert.equal(result.items[0]!.ecoExperienceMatch?.evidenceStatus, 'verified');
  assert.match(result.items[0]!.ecoExperienceMatch!.reason, /摄影.*湖畔观景台/);
  assert.equal(result.meta.maximumPositionBoost, 2);
  assert.equal(result.meta.affectedVillageCount, 1);
});

test('生态兴趣可匹配生态研学/慢行，多兴趣只按实际命中兴趣占比加权', () => {
  const ecoSignal = signal(1, {
    recommendations: [
      signal(1).recommendations[0]!,
      {
        ...signal(1).recommendations[0]!,
        experienceType: { id: 'eco-education', name: '生态科普' },
        resourceId: 2,
        resourceName: '自然生态科普点',
      },
    ],
  });
  const result = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 80)],
    tags,
    new Map([[1, ecoSignal]]),
    { preferences: preference([1, 2]), sort: 'recommended', limit: 10 },
  );
  const matched = result.items[0]!.ecoExperienceMatch!;
  assert.deepEqual(matched.matchedInterests, ['生态', '摄影']);
  assert.equal(matched.experienceTypes.length, 2);
  assert.equal(result.meta.applied, true);
});

test('只选择生态兴趣时，只使用生态兴趣对应的已匹配体验信号', () => {
	const result = rerankByEcoExperiencePreference(
		[item(1, 80), item(2, 81)],
		tags,
		new Map([[1, signal(1)]]),
		{ preferences: preference([1]), sort: 'recommended', limit: 10 },
	);
	assert.deepEqual(result.items[0]!.ecoExperienceMatch?.matchedInterests, ['生态']);
	assert.equal(result.items[0]!.ecoExperienceMatch?.experienceTypes[0]?.id, 'nature-photography');
});

test('演示体验信号折减且理由显式披露演示数据', () => {
  const demo = signal(1, {
    evaluationStatus: 'demo',
    isDemo: true,
    evaluation: { ...signal(1).evaluation, sourceType: 'demo', ruleVersion: 'eco-demo-v1', evidenceStatus: 'demo' },
    recommendations: [
      {
        ...signal(1).recommendations[0]!,
        evidenceStatus: 'demo',
        dataSource: { status: 'demo', sources: [], reviewStatus: null },
      },
    ],
  });
  const result = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 80)],
    tags,
    new Map([[1, demo]]),
    { preferences: preference([2]), sort: 'recommended', limit: 10 },
  );
  assert.equal(result.items[0]!.ecoExperienceMatch?.isDemo, true);
  assert.match(result.items[0]!.ecoExperienceMatch!.reason, /演示体验匹配/);
  const expected = ECO_PREFERENCE_RERANK.maximumPositionBoost * ECO_PREFERENCE_RERANK.demoEvidenceFactor;
  assert.ok(expected < ECO_PREFERENCE_RERANK.maximumPositionBoost);
  assert.equal(result.items[0]!.totalScore, 80);
});

test('生态评价为真实但匹配资源为演示时，整体理由和证据等级仍标为演示', () => {
	const mixed = signal(1, {
		recommendations: [
			{
				...signal(1).recommendations[0]!,
				evidenceStatus: 'demo',
				dataSource: { status: 'demo', sources: [], reviewStatus: null },
			},
		],
	});
	const result = rerankByEcoExperiencePreference(
		[item(1, 80), item(2, 80)],
		tags,
		new Map([[1, mixed]]),
		{ preferences: preference([2]), sort: 'recommended', limit: 10 },
	);
	assert.equal(result.items[0]!.ecoExperienceMatch?.evidenceStatus, 'demo');
	assert.match(result.items[0]!.ecoExperienceMatch!.reason, /演示体验匹配/);
});

test('无兴趣、无资源匹配、缺失生态数据和明确排序不产生生态加成', () => {
  const noInterest = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 81)],
    tags,
    new Map([[1, signal(1)]]),
    { preferences: preference([]), sort: 'recommended', limit: 10 },
  );
  assert.deepEqual(noInterest.items.map((value) => value.villageId), [1, 2]);
  assert.equal(noInterest.meta.applied, false);
  assert.equal(noInterest.items[0]!.ecoExperienceMatch, undefined);

  const noResource = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 81)],
    tags,
    new Map([[1, signal(1, { recommendations: [] })]]),
    { preferences: preference([2]), sort: 'recommended', limit: 10 },
  );
  assert.deepEqual(noResource.items.map((value) => value.villageId), [1, 2]);

  const insufficient = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 81)],
    tags,
    new Map([[1, signal(1, { evaluationStatus: 'insufficient-data', recommendations: [] })]]),
    { preferences: preference([2]), sort: 'recommended', limit: 10 },
  );
  assert.deepEqual(insufficient.items.map((value) => value.villageId), [1, 2]);

  const explicitSort = rerankByEcoExperiencePreference(
    [item(1, 80), item(2, 81)],
    tags,
    new Map([[1, signal(1)]]),
    { preferences: preference([2]), sort: 'environment', limit: 10 },
  );
  assert.deepEqual(explicitSort.items.map((value) => value.villageId), [1, 2]);
  assert.equal(explicitSort.meta.applied, false);
});

test('已被原算法严格预算或距离过滤的乡村不能由重排层重新加入', () => {
  const selected = [item(1, 80), item(2, 81)];
  const result = rerankByEcoExperiencePreference(
    selected,
    tags,
    new Map([[3, signal(3)]]),
    { preferences: preference([2]), sort: 'recommended', limit: 10 },
  );
  assert.deepEqual(result.items.map((value) => value.villageId).sort(), [1, 2]);
  assert.equal(result.items.some((value) => value.villageId === 3), false);
});

test('生态单兴趣匹配与同分排序在相同输入下保持确定性', () => {
	const selected = [item(2, 81), item(1, 81), item(3, 81)];
	const inputs = {
		preferences: preference([1]),
		sort: 'recommended' as const,
		limit: 10,
	};
	const signals = new Map([[1, signal(1)]]);
	const first = rerankByEcoExperiencePreference(selected, tags, signals, inputs);
	const second = rerankByEcoExperiencePreference(selected, tags, signals, inputs);
	assert.deepEqual(
		first.items.map((value) => value.villageId),
		second.items.map((value) => value.villageId),
	);
	assert.deepEqual(first.items.map((value) => value.villageId), [1, 2, 3]);
	assert.deepEqual(first.items.map((value) => value.totalScore), [81, 81, 81]);
});

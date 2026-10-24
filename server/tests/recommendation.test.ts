import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateRecommendations,
  priceMatchScore,
  straightLineDistanceKm,
} from '../src/algorithms/recommendation.js';
import { DEFAULT_RECOMMENDATION_WEIGHTS } from '../src/config/recommendation.js';
import {
  defaultPreferences,
  type Preferences,
  type RecommendationCandidate,
  type SortMode,
} from '../src/types/tourism.js';

const tags = [
  { id: 1, name: '生态' },
  { id: 2, name: '亲子' },
];
test('未知费用或坐标不进入推荐；严格和软预算均不将NULL当免费', () => {
  for (const budgetMode of ['strict', 'soft'] as const) {
    const result = calculateRecommendations(
      [
        { ...candidate(1), averageCost: null },
        { ...candidate(2), coordinates: null },
        { ...candidate(3), averageCost: 0 },
      ],
      tags,
      {
        preferences: { ...defaultPreferences(), budgetMode, budgetMax: 300 },
        sort: 'price',
        limit: 10,
      },
    );
    assert.equal(result.meta.excludedInsufficientData, 2);
    assert.deepEqual(
      result.items.map((item) => item.villageId),
      [3],
    );
  }
});
function candidate(id = 1): RecommendationCandidate {
  return {
    id,
    tagIds: [1],
    averageCost: 300,
    coordinates: { longitude: 0, latitude: 0 },
    tourismScore: 80,
    transportScore: 80,
    accommodationScore: 80,
    sourceType: 'demo',
    updatedAt: '2026-10-11T00:00:00Z',
    environment: {
      totalScore: 80,
      status: 'complete',
      missingItems: [],
      sourceType: 'demo',
      source: '演示分项',
      updatedAt: '2026-10-11T00:00:00Z',
      ruleVersion: 'eco-demo-v1',
    },
  };
}
test('pending initial resource scores are excluded, while explicitly evaluated zero scores remain legal', () => {
  const pending = {
    ...candidate(1),
    tourismScore: 0,
    transportScore: 0,
    accommodationScore: 0,
    resourceScorePending: true,
  };
  const ready = { ...pending, id: 2, resourceScorePending: false };
  const result = calculateRecommendations([pending, ready], tags, {
    preferences: defaultPreferences(),
    sort: 'recommended',
    limit: 10,
  });
  assert.equal(result.meta.excludedInsufficientResources, 1);
  assert.equal(result.meta.excludedInsufficientData, 0);
  assert.deepEqual(
    result.items.map((i) => i.villageId),
    [2],
  );
  assert.equal(result.items[0]!.scoreBreakdown.tourism.score, 0);
});
function recommend(
  candidates: RecommendationCandidate[],
  preferences: Preferences = defaultPreferences(),
  sort: SortMode = 'recommended',
  limit = 50,
) {
  return calculateRecommendations(candidates, tags, { preferences, sort, limit });
}
test('six default weights sum to one and each contribution follows the documented formula', () => {
  assert.ok(
    Math.abs(Object.values(DEFAULT_RECOMMENDATION_WEIGHTS).reduce((a, b) => a + b, 0) - 1) < 1e-12,
  );
  const result = recommend([candidate()], { ...defaultPreferences(), tagIds: [1] }).items[0]!;
  assert.equal(result.totalScore, 88);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(result.scoreBreakdown).map(([key, value]) => [key, value.contribution]),
    ),
    { preference: 30, tourism: 20, environment: 16, transport: 8, accommodation: 4, price: 10 },
  );
});
test('missing interests are neutral and duplicated tags do not inflate the score', () => {
  assert.equal(recommend([candidate()]).items[0]!.scoreBreakdown.preference.score, 50);
  const result = recommend([candidate()], { ...defaultPreferences(), tagIds: [1, 1, 2] }).items[0]!;
  assert.equal(result.scoreBreakdown.preference.score, 50);
  assert.deepEqual(result.matchedTags, ['生态']);
  assert.throws(
    () => recommend([candidate()], { ...defaultPreferences(), tagIds: [999] }),
    /标签不存在/,
  );
});
test('changing interests changes the winning village and matching reasons', () => {
  const family = { ...candidate(2), tagIds: [2] };
  const ecology = recommend([candidate(), family], { ...defaultPreferences(), tagIds: [1] });
  const parent = recommend([candidate(), family], { ...defaultPreferences(), tagIds: [2] });
  assert.equal(ecology.items[0]!.villageId, 1);
  assert.equal(parent.items[0]!.villageId, 2);
  assert.ok(parent.items[0]!.reasons.includes('符合亲子偏好'));
});
test('strict budget bounds are inclusive; no matching budget returns an explained empty result', () => {
  const villages = [
    candidate(1),
    { ...candidate(2), averageCost: 500 },
    { ...candidate(3), averageCost: 500.01 },
  ];
  const preferences = { ...defaultPreferences(), budgetMin: 300, budgetMax: 500 };
  const result = recommend(villages, preferences);
  assert.deepEqual(
    result.items.map((item) => item.villageId),
    [1, 2],
  );
  assert.equal(result.meta.filteredBudget, 1);
  const empty = recommend(villages, { ...preferences, budgetMin: 0, budgetMax: 1 });
  assert.equal(empty.items.length, 0);
  assert.equal(empty.meta.filteredBudget, 3);
});
test('soft budget prices decay linearly and explanations distinguish below and above budget', () => {
  const p = {
    ...defaultPreferences(),
    budgetMode: 'soft' as const,
    budgetMin: 300,
    budgetMax: 500,
  };
  assert.equal(priceMatchScore(450, p), 100);
  assert.equal(priceMatchScore(650, p), 50);
  assert.equal(priceMatchScore(1200, p), 0);
  assert.equal(priceMatchScore(0, { ...p, budgetMin: 0, budgetMax: 0 }), 100);
  assert.equal(priceMatchScore(150, { ...p, budgetMin: 0, budgetMax: 0 }), 50);
  assert.equal(priceMatchScore(100000, defaultPreferences()), 100);
  const result = recommend(
    [
      { ...candidate(1), averageCost: 200 },
      { ...candidate(2), averageCost: 650 },
    ],
    p,
  );
  assert.ok(
    result.items
      .find((item) => item.villageId === 1)!
      .reasons.some((reason) => reason.includes('低于预算下限')),
  );
  assert.ok(
    result.items
      .find((item) => item.villageId === 2)!
      .reasons.some((reason) => reason.includes('超出预算上限')),
  );
  assert.equal(result.meta.filteredBudget, 0);
});
test('custom weights keep preference at 30 percent and normalize the remaining 70 percent', () => {
  const p = {
    ...defaultPreferences(),
    weightMode: 'custom' as const,
    focusWeights: { tourism: 0, environment: 5, transport: 0, accommodation: 0, price: 0 },
  };
  const result = recommend([candidate()], p);
  assert.equal(result.meta.effectiveWeights.preference, 0.3);
  assert.equal(result.meta.effectiveWeights.environment, 0.7);
  assert.equal(result.items[0]!.totalScore, 71);
  const contrasting = [
    {
      ...candidate(1),
      tourismScore: 0,
      environment: { ...candidate().environment, totalScore: 100 },
    },
    {
      ...candidate(2),
      tourismScore: 100,
      environment: { ...candidate().environment, totalScore: 0 },
    },
  ];
  assert.equal(recommend(contrasting).items[0]!.villageId, 2);
  assert.equal(recommend(contrasting, p).items[0]!.villageId, 1);
  for (const value of [0.001, 1, 5]) {
    const custom = recommend([candidate()], {
      ...p,
      focusWeights: { tourism: value, environment: 5, transport: 2, accommodation: 1, price: 3 },
    });
    assert.ok(
      Math.abs(Object.values(custom.meta.effectiveWeights).reduce((a, b) => a + b, 0) - 1) < 1e-12,
    );
  }
  const zeros = { tourism: 0, environment: 0, transport: 0, accommodation: 0, price: 0 };
  assert.throws(() => recommend([candidate()], { ...p, focusWeights: zeros }), /关注因素/);
  assert.deepEqual(
    recommend([candidate()], { ...defaultPreferences(), focusWeights: zeros }).meta
      .effectiveWeights,
    DEFAULT_RECOMMENDATION_WEIGHTS,
  );
});
test('missing or invalid ecology is excluded without substituting zero or changing weights', () => {
  const variants = [null, Number.NaN, -1, 101].map((score, index) => ({
    ...candidate(index + 1),
    environment: { ...candidate().environment, totalScore: score },
  }));
  variants.push({
    ...candidate(5),
    environment: { ...candidate().environment, totalScore: 90, missingItems: ['air'] },
  });
  const result = recommend(variants);
  assert.equal(result.items.length, 0);
  assert.equal(result.meta.excludedInsufficientData, 5);
  assert.deepEqual(result.meta.effectiveWeights, DEFAULT_RECOMMENDATION_WEIGHTS);
});
test('valid score boundaries stay within 0..100 and invalid resource scores are explicit exclusions', () => {
  const perfect = {
    ...candidate(1),
    tourismScore: 100,
    transportScore: 100,
    accommodationScore: 100,
    environment: { ...candidate().environment, totalScore: 100 },
  };
  const zero = {
    ...candidate(2),
    tagIds: [],
    averageCost: 1000,
    tourismScore: 0,
    transportScore: 0,
    accommodationScore: 0,
    environment: { ...candidate().environment, totalScore: 0 },
  };
  const result = recommend([perfect, zero, { ...candidate(3), tourismScore: Number.NaN }], {
    ...defaultPreferences(),
    tagIds: [1],
    budgetMode: 'soft',
    budgetMax: 0,
  });
  assert.equal(result.items.find((item) => item.villageId === 2)!.totalScore, 0);
  assert.equal(
    recommend([perfect], { ...defaultPreferences(), tagIds: [1] }).items[0]!.totalScore,
    100,
  );
  assert.equal(result.meta.excludedInvalidData, 1);
});
test('distance requires an explicit origin, uses raw distances for limits, and never changes weights', () => {
  assert.throws(
    () => recommend([candidate()], { ...defaultPreferences(), distanceLimitKm: 1 }),
    /出发地/,
  );
  assert.throws(() => recommend([candidate()], defaultPreferences(), 'distance'), /出发地/);
  const result = recommend(
    [candidate(1), { ...candidate(2), coordinates: { longitude: 0.008994, latitude: 0 } }],
    { ...defaultPreferences(), origin: { longitude: 0, latitude: 0 }, distanceLimitKm: 1 },
  );
  assert.deepEqual(
    result.items.map((item) => item.villageId),
    [1],
  );
  assert.equal(result.meta.filteredDistance, 1);
  assert.deepEqual(result.meta.effectiveWeights, DEFAULT_RECOMMENDATION_WEIGHTS);
  assert.equal(
    straightLineDistanceKm({ longitude: 0, latitude: 0 }, { longitude: 0, latitude: 0 }),
    0,
  );
  assert.ok(
    Number.isFinite(
      straightLineDistanceKm({ longitude: 0, latitude: 90 }, { longitude: 180, latitude: -90 }),
    ),
  );
});
test('sorting preserves calculated scores, ties are stable, and distance ties are not caused by rounding', () => {
  for (const sort of ['recommended', 'environment', 'tourism', 'price'] as const) {
    assert.deepEqual(
      recommend([candidate(3), candidate(1), candidate(2)], defaultPreferences(), sort).items.map(
        (item) => item.villageId,
      ),
      [1, 2, 3],
    );
  }
  const p = { ...defaultPreferences(), origin: { longitude: 0, latitude: 0 } };
  const distance = recommend(
    [
      { ...candidate(1), coordinates: { longitude: 0.000005, latitude: 0 } },
      { ...candidate(2), coordinates: { longitude: 0.000003, latitude: 0 } },
    ],
    p,
    'distance',
  );
  assert.deepEqual(
    distance.items.map((item) => item.villageId),
    [2, 1],
  );
  assert.equal(distance.items[0]!.distanceKm, distance.items[1]!.distanceKm);
  const mixed = [candidate(1), { ...candidate(2), averageCost: 100 }];
  const original = new Map(recommend(mixed).items.map((item) => [item.villageId, item.totalScore]));
  for (const item of recommend(mixed, defaultPreferences(), 'price').items)
    assert.equal(item.totalScore, original.get(item.villageId));
});
test('all candidates are scored before top N selection and input is not mutated', () => {
  const villages = Array.from({ length: 1020 }, (_, index) => ({
    ...candidate(index + 1),
    tagIds: index === 1019 ? [2] : [1],
  }));
  const preferences = { ...defaultPreferences(), tagIds: [2] };
  const snapshot = JSON.stringify({ villages, preferences });
  const result = recommend(villages, preferences, 'recommended', 1);
  assert.equal(result.items[0]!.villageId, 1020);
  assert.equal(result.meta.totalCandidates, 1020);
  assert.equal(result.meta.totalEligible, 1020);
  assert.equal(result.meta.returnedCount, 1);
  assert.equal(JSON.stringify({ villages, preferences }), snapshot);
});
test('pure engine enforces input limits and exposes score provenance', () => {
  for (const limit of [0, 101, 1.5])
    assert.throws(() => recommend([candidate()], defaultPreferences(), 'recommended', limit));
  const result = recommend([candidate()]);
  assert.equal(result.meta.ruleVersion, 'recommendation-v1');
  assert.equal(result.items[0]!.scoreSources.village.sourceType, 'demo');
  assert.equal(result.items[0]!.scoreSources.environment.ruleVersion, 'eco-demo-v1');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEcoExperienceComparison,
  type EcoComparisonEntry,
} from '../src/domain/eco-experience/comparison.js';
import { buildEcoThemeTours } from '../src/domain/eco-experience/themeTours.js';
import type {
  EcoEvaluationInput,
  EcoExperienceResponse,
  EcoExperienceRecommendation,
} from '../src/domain/eco-experience/types.js';
import type { EnvironmentKey } from '../src/types/tourism.js';

const dimensions: EnvironmentKey[] = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'];
const today = '2026-10-30';

function recommendation(
  id: number,
  experienceId: string,
  experienceName: string,
  name: string,
  evidenceStatus: 'verified' | 'demo' = 'verified',
): EcoExperienceRecommendation {
  return {
    experienceType: { id: experienceId, name: experienceName },
    resourceId: id,
    resourceType: 'scenic-spots',
    resourceName: name,
    relatedDimensions: [
      { dimension: 'water', label: '水环境', score: 90, leadOverOtherDimensions: 15 },
    ],
    recommendationReason: `${name}与已识别的水环境优势相匹配。`,
    evidenceStatus,
    dataSource: {
      status: evidenceStatus,
      sources:
        evidenceStatus === 'verified'
          ? [{ title: '景点资料', publisher: '乡村资料', collectedOn: today }]
          : [],
      reviewStatus: evidenceStatus === 'verified' ? 'approved' : null,
    },
    availability: 'active',
    ranking: {
      matchRankScore: 90,
      factors: {
        dimensionScore: 90,
        dimensionLead: 30,
        resourceTextMatch: 100,
        evaluationEvidence: evidenceStatus === 'verified' ? 100 : 60,
        resourceEvidence: evidenceStatus === 'verified' ? 100 : 60,
      },
    },
  };
}

function response(
  recommendations: EcoExperienceRecommendation[] = [],
  options: {
    status?: EcoExperienceResponse['evaluationStatus'];
    demo?: boolean;
    date?: string;
    version?: string;
  } = {},
): EcoExperienceResponse {
  const demo = options.demo ?? false;
  return {
    villageId: 1,
    evaluationStatus: options.status ?? (demo ? 'demo' : 'ready'),
    isDemo: demo,
    evaluation: {
      id: 1,
      recordDate: options.date ?? today,
      updatedAt: `${today}T08:00:00Z`,
      sourceType: demo ? 'demo' : 'monitor',
      source: demo ? '演示数据' : '已核验监测资料',
      ruleVersion: options.version ?? 'eco-project-raw-v1',
      evidenceStatus: demo ? 'demo' : 'verified',
    },
    strengths: demo
      ? [{ dimension: 'water', label: '水环境', score: 92, leadOverOtherDimensions: 16 }]
      : [{ dimension: 'water', label: '水环境', score: 90, leadOverOtherDimensions: 15 }],
    recommendations,
    resourceEvidenceSummary: {
      active: recommendations.length,
      unavailable: 0,
      verified: recommendations.filter((item) => item.evidenceStatus === 'verified').length,
      demo: recommendations.filter((item) => item.evidenceStatus === 'demo').length,
      unverified: 0,
      missingSource: 0,
      needsReverification: 0,
      truncated: false,
    },
    generatedAt: `${today}T08:00:00Z`,
  };
}

function evaluation(id: number, overrides: Partial<EcoEvaluationInput> = {}): EcoEvaluationInput {
  return {
    id,
    scores: { air: 70, water: 90, soil: 65, ecology: 70, garbage: 60, agriculture: 68 },
    totalScore: 72,
    status: 'complete',
    missingItems: [],
    sourceType: 'monitor',
    source: '已核验监测资料',
    recordDate: today,
    updatedAt: `${today}T08:00:00Z`,
    ruleVersion: 'eco-project-raw-v1',
    inputMode: 'raw',
    ...overrides,
  };
}

function entry(
  id: number,
  experience: EcoExperienceResponse,
  ecoEvaluation: EcoEvaluationInput = evaluation(id),
): EcoComparisonEntry {
  return {
    villageId: id,
    villageName: `测试乡村${id}`,
    available: true,
    input: {
      village: {
        id,
        name: `测试乡村${id}`,
        address: `测试地址${id}`,
        sourceType: 'monitor',
        provenance: null,
      },
      evaluation: ecoEvaluation,
      resources: [],
      resourcesTruncated: false,
    },
    experience: { ...experience, villageId: id },
  };
}

test('生态主题按12A资源匹配分组，多站排序稳定、资源去重且不制造坐标或图片', () => {
  const result = buildEcoThemeTours(
    response([
      recommendation(11, 'water-viewing', '滨水观景', '湖畔观景点'),
      recommendation(12, 'water-viewing', '滨水观景', '河岸步道'),
      recommendation(11, 'nature-photography', '自然观察与摄影', '湖畔观景点'),
      recommendation(13, 'eco-education', '生态科普', '湿地科普点'),
    ]),
  );
  const water = result.themes.find((theme) => theme.id === 'water-slow')!;
  assert.equal(water.name, '滨水慢游');
  assert.deepEqual(
    water.stations.map((station) => station.resourceName),
    ['湖畔观景点', '河岸步道'],
  );
  assert.deepEqual(
    water.stations.map((station) => station.stationOrder),
    [1, 2],
  );
  assert.ok(
    water.stations.every((station) => station.coordinates === null && station.imageUrl === null),
  );
  assert.equal(result.route.available, false);
  assert.match(result.route.limitation, /不提供地图路线、距离或耗时/);
  assert.equal(result.themes.find((theme) => theme.id === 'nature-photo')!.stations.length, 1);
});

test('单站按实际数量返回；无优势或生态不足时不生成站点', () => {
  const single = buildEcoThemeTours(
    response([recommendation(21, 'eco-education', '生态科普', '土壤科普点')]),
  );
  assert.equal(single.themes.length, 1);
  assert.equal(single.themes[0]!.stations.length, 1);
  const noMatch = buildEcoThemeTours(response([]));
  assert.deepEqual(noMatch.themes, []);
  assert.match(noMatch.limitations.join(''), /没有与可确认生态优势匹配/);
  const insufficient = buildEcoThemeTours(
    response([recommendation(22, 'water-viewing', '滨水观景', '测试湖景')], {
      status: 'insufficient-data',
    }),
  );
  assert.deepEqual(insufficient.themes, []);
  assert.match(insufficient.limitations.join(''), /不足以识别/);
});

test('演示评价和演示资源继续标注，重复资源仅作为同主题一个站点', () => {
  const result = buildEcoThemeTours(
    response(
      [
        recommendation(31, 'water-viewing', '滨水观景', '演示湖畔', 'demo'),
        recommendation(31, 'water-viewing', '滨水观景', '演示湖畔', 'demo'),
      ],
      { demo: true },
    ),
  );
  assert.equal(result.isDemo, true);
  assert.equal(result.themes[0]!.stations.length, 1);
  assert.equal(result.themes[0]!.stations[0]!.evidenceStatus, 'demo');
  assert.match(result.limitations.join(''), /演示数据/);
  assert.deepEqual(
    buildEcoThemeTours(response([recommendation(31, 'water-viewing', '滨水观景', '演示湖畔')]))
      .themes,
    buildEcoThemeTours(response([recommendation(31, 'water-viewing', '滨水观景', '演示湖畔')]))
      .themes,
  );
});

test('未核验资源不进入主题站点，即使调用方构造了非12A标准推荐项也不会显示', () => {
  const unverified = {
    ...recommendation(35, 'water-viewing', '滨水观景', '来源待核验的湖畔点'),
    evidenceStatus: 'unverified' as const,
    dataSource: { status: 'unverified' as const, sources: [], reviewStatus: 'pending' as const },
  };
  assert.deepEqual(buildEcoThemeTours(response([unverified])).themes, []);
});

test('同版同日期真实评价可逐维比较并结合摄影偏好识别有证据的体验差异', () => {
  const photographer = recommendation(41, 'nature-photography', '自然观察与摄影', '已核验观景台');
  const left = entry(1, response([photographer]));
  const rightEvaluation = evaluation(2, {
    scores: { air: 70, water: 72, soil: 65, ecology: 70, garbage: 60, agriculture: 68 },
  });
  const right = entry(
    2,
    response([recommendation(42, 'eco-education', '生态科普', '科普展点')]),
    rightEvaluation,
  );
  const result = buildEcoExperienceComparison([left, right], ['摄影']);
  assert.equal(result.status, 'comparable');
  assert.equal(result.dimensions.length, 6);
  assert.equal(result.dimensions.find((dimension) => dimension.dimension === 'water')!.spread, 18);
  assert.match(result.preferenceConclusion, /测试乡村1.*更匹配/);
  assert.equal(result.villages[0]!.experiences[0]!.resourceName, '已核验观景台');
});

test('日期、规则版本或部分NULL不一致时拒绝生态分项比较，不生成赢家', () => {
  const first = entry(1, response([]));
  const versionMismatch = entry(
    2,
    response([], { version: 'eco-other-v2' }),
    evaluation(2, { ruleVersion: 'eco-other-v2' }),
  );
  const versionResult = buildEcoExperienceComparison([first, versionMismatch], ['摄影']);
  assert.equal(versionResult.status, 'evaluation-version-mismatch');
  assert.deepEqual(versionResult.dimensions, []);
  assert.match(versionResult.preferenceConclusion, /不判断哪个乡村更符合偏好/);

  const dateMismatch = entry(
    2,
    response([], { date: '2026-10-29' }),
    evaluation(2, { recordDate: '2026-10-29' }),
  );
  assert.equal(
    buildEcoExperienceComparison([first, dateMismatch], []).status,
    'evaluation-date-mismatch',
  );

  const missing = entry(
    2,
    response([]),
    evaluation(2, { scores: { ...evaluation(2).scores, soil: null } }),
  );
  const missingResult = buildEcoExperienceComparison([first, missing], []);
  assert.equal(missingResult.status, 'insufficient-data');
  assert.deepEqual(missingResult.dimensions, []);
});

test('演示资料不产生真实分项胜负，亲子兴趣没有适用性核验时不推断适配', () => {
  const demoLeft = entry(
    1,
    response([recommendation(51, 'nature-photography', '自然摄影', '演示观景台', 'demo')], {
      demo: true,
    }),
  );
  const demoRight = entry(2, response([], { demo: true }), evaluation(2, { sourceType: 'demo' }));
  const demoResult = buildEcoExperienceComparison([demoLeft, demoRight], ['摄影']);
  assert.equal(demoResult.status, 'demo-data');
  assert.deepEqual(demoResult.dimensions, []);
  assert.equal(demoResult.villages[0]!.isDemo, true);

  const family = buildEcoExperienceComparison(
    [entry(1, response([])), entry(2, response([]))],
    ['亲子'],
  );
  assert.match(family.preferenceConclusion, /没有经过适用性核验/);
  assert.ok(family.limitations.some((limitation) => limitation.includes('儿童适用性')));

  const noInterest = buildEcoExperienceComparison(
    [entry(1, response([])), entry(2, response([]))],
    [],
  );
  assert.match(noInterest.preferenceConclusion, /未设置兴趣偏好/);
});

test('不同乡村各有不同已核验体验且覆盖相同偏好时不强行选赢家', () => {
  const result = buildEcoExperienceComparison(
    [
      entry(1, response([recommendation(61, 'nature-photography', '自然摄影', '湖畔观景台')])),
      entry(2, response([recommendation(62, 'nature-photography', '自然摄影', '山林观景台')])),
    ],
    ['摄影'],
  );
  assert.equal(result.status, 'comparable');
  assert.match(result.preferenceConclusion, /不足以判定唯一更合适/);
  assert.ok(dimensions.length === result.dimensions.length);
});

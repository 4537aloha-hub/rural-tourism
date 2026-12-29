import type { EcoExperienceResponse } from './types.js';
import type { Recommendation, RecommendationInput } from '../../types/tourism.js';

export const ECO_PREFERENCE_RERANK = Object.freeze({
  ruleVersion: 'eco-preference-rerank-v1',
  maximumPositionBoost: 2,
  demoEvidenceFactor: 0.35,
  interests: Object.freeze({
    摄影: ['nature-photography'],
    生态: ['forest-walking', 'nature-photography', 'eco-education', 'countryside-walking'],
    徒步: ['forest-walking', 'countryside-walking'],
  } satisfies Record<string, readonly string[]>),
});

export interface EcoPreferenceMatch {
  matchedInterests: string[];
  experienceTypes: Array<{
    id: string;
    name: string;
    resourceName: string;
    evidenceStatus: 'verified' | 'demo';
  }>;
  isDemo: boolean;
  evidenceStatus: 'verified' | 'demo';
  reason: string;
}

export interface EcoRerankMeta {
  ruleVersion: string;
  applied: boolean;
  maximumPositionBoost: number;
  affectedVillageCount: number;
}

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function buildReason(match: EcoPreferenceMatch, signals: EcoExperienceResponse[]) {
  const pairs = [
    ...new Map(
      match.experienceTypes.map((item) => [`${item.resourceName}:${item.name}`, item]),
    ).values(),
  ];
  const resourceExperiences = pairs
    .slice(0, 2)
    .map((item) => `${item.resourceName}（${item.name}）`);
  const dimensions = [
    ...new Set(
      signals.flatMap((signal) =>
        signal.recommendations
          .filter((item) => match.experienceTypes.some((type) => type.id === item.experienceType.id))
          .flatMap((item) => item.relatedDimensions.map((dimension) => dimension.label)),
      ),
    ),
  ];
  const sentence = `你偏好${match.matchedInterests.join('、')}；该乡村有${
    match.isDemo ? '' : '已核验的'
  }${resourceExperiences.join('、')}资源，与${dimensions.join('、')}生态优势相关。`;
  return match.isDemo
    ? `演示体验匹配：${sentence}资料含演示数据，不代表真实开放或体验质量。`
    : sentence;
}

/**
 * 只调整既有推荐结果的顺序，不改动综合分、分项贡献、过滤结果或预算/距离约束。
 * 非综合排序、无生态兴趣标签或无 12A 匹配时，结果顺序与输入完全一致。
 */
export function rerankByEcoExperiencePreference(
  items: Recommendation[],
  tags: Array<{ id: number; name: string }>,
  signals: ReadonlyMap<number, EcoExperienceResponse>,
  input: RecommendationInput,
) {
  const meta: EcoRerankMeta = {
    ruleVersion: ECO_PREFERENCE_RERANK.ruleVersion,
    applied: false,
    maximumPositionBoost: ECO_PREFERENCE_RERANK.maximumPositionBoost,
    affectedVillageCount: 0,
  };
  if (input.sort !== 'recommended') return { items, meta };

  const namesById = new Map(tags.map((tag) => [tag.id, tag.name]));
  const ecoInterests = [...new Set(input.preferences.tagIds.map((id) => namesById.get(id)!))]
    .map((name) => ({
      name,
      experienceTypes:
        ECO_PREFERENCE_RERANK.interests[name as keyof typeof ECO_PREFERENCE_RERANK.interests],
    }))
    .filter((item): item is { name: string; experienceTypes: string[] } =>
      Array.isArray(item.experienceTypes),
    );
  if (!ecoInterests.length) return { items, meta };

  const originalPosition = new Map(items.map((item, index) => [item.villageId, index]));
  const boosts = new Map<number, number>();
  const output = items.map((item) => {
    const signal = signals.get(item.villageId);
    if (!signal || (signal.evaluationStatus !== 'ready' && signal.evaluationStatus !== 'demo'))
      return item;
    const applicableIds = new Set(
      ecoInterests.flatMap((interest) => interest.experienceTypes),
    );
    const experienceMatches = signal.recommendations.filter((recommendation) =>
      applicableIds.has(recommendation.experienceType.id),
    );
    if (!experienceMatches.length) return item;

    const matchedInterests = ecoInterests
      .filter((interest) =>
        experienceMatches.some((match) => interest.experienceTypes.includes(match.experienceType.id)),
      )
      .map((interest) => interest.name);
    // 演示生态评价或任一演示资源都会降低证据等级，避免混合信号被标成全真实。
    const isDemo =
      signal.isDemo || experienceMatches.some((match) => match.evidenceStatus === 'demo');
    const evidenceStatus = isDemo ? 'demo' : 'verified';
    const match: EcoPreferenceMatch = {
      matchedInterests,
      experienceTypes: [
        ...new Map(
          experienceMatches.map((recommendation) => [
            recommendation.experienceType.id,
            {
              id: recommendation.experienceType.id,
              name: recommendation.experienceType.name,
              resourceName: recommendation.resourceName,
              evidenceStatus: recommendation.evidenceStatus as 'verified' | 'demo',
            },
          ]),
        ).values(),
      ],
      isDemo,
      evidenceStatus,
      reason: '',
    };
    match.reason = buildReason(match, [signal]);
    const interestCoverage = matchedInterests.length / ecoInterests.length;
    const evidenceFactor = isDemo ? ECO_PREFERENCE_RERANK.demoEvidenceFactor : 1;
    const boost = round(
      ECO_PREFERENCE_RERANK.maximumPositionBoost * interestCoverage * evidenceFactor,
    );
    if (boost <= 0) return item;
    boosts.set(item.villageId, boost);
    return { ...item, ecoExperienceMatch: match };
  });

  if (!boosts.size) return { items, meta };
  const lookup = new Map(output.map((item) => [item.villageId, item]));
  const ranked = output.slice().sort((a, b) => {
    const scoreA = a.totalScore + (boosts.get(a.villageId) ?? 0);
    const scoreB = b.totalScore + (boosts.get(b.villageId) ?? 0);
    return (
      scoreB - scoreA ||
      b.totalScore - a.totalScore ||
      originalPosition.get(a.villageId)! - originalPosition.get(b.villageId)!
    );
  });
  // This consistency guard makes the function safe to evolve without silently dropping rows.
  if (ranked.some((item) => !lookup.has(item.villageId))) return { items, meta };
  meta.applied = true;
  meta.affectedVillageCount = boosts.size;
  return { items: ranked, meta };
}

import {
  DEFAULT_RECOMMENDATION_WEIGHTS,
  EARTH_RADIUS_KM,
  FOCUS_KEYS,
  PRICE_REFERENCE_MINIMUM,
  RECOMMENDATION_RULE_VERSION,
} from '../config/recommendation.js';
import type {
  Preferences,
  RecommendationCandidate,
  RecommendationInput,
  RecommendationResponse,
  ScoreKey,
} from '../types/tourism.js';
import { recommendationSchema } from '../validators/recommendation.js';
import { HttpError } from '../utils/errors.js';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const validScore = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
export function effectiveWeights(preferences: Preferences): Record<ScoreKey, number> {
  const weights = { ...DEFAULT_RECOMMENDATION_WEIGHTS };
  if (preferences.weightMode === 'custom') {
    const sum = FOCUS_KEYS.reduce((total, key) => total + preferences.focusWeights[key], 0);
    for (const key of FOCUS_KEYS)
      weights[key] = (preferences.focusWeights[key] / sum) * (1 - weights.preference);
  }
  return weights;
}
export function straightLineDistanceKm(
  origin: NonNullable<Preferences['origin']>,
  target: NonNullable<Preferences['origin']>,
) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const a =
    Math.sin(radians(target.latitude - origin.latitude) / 2) ** 2 +
    Math.cos(radians(origin.latitude)) *
      Math.cos(radians(target.latitude)) *
      Math.sin(radians(target.longitude - origin.longitude) / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}
export function budgetGap(cost: number, preferences: Preferences) {
  if (preferences.budgetMin !== null && cost < preferences.budgetMin)
    return preferences.budgetMin - cost;
  if (preferences.budgetMax !== null && cost > preferences.budgetMax)
    return cost - preferences.budgetMax;
  return 0;
}
export function priceMatchScore(cost: number, preferences: Preferences) {
  const scale = Math.max(
    (preferences.budgetMax ?? preferences.budgetMin ?? PRICE_REFERENCE_MINIMUM) -
      (preferences.budgetMin ?? 0),
    PRICE_REFERENCE_MINIMUM,
  );
  return Math.max(0, 100 - (budgetGap(cost, preferences) / scale) * 100);
}

// 纯函数：不读数据库、不访问登录态，也不修改候选资料或用户输入。
export function calculateRecommendations(
  candidates: RecommendationCandidate[],
  tags: { id: number; name: string }[],
  input: RecommendationInput,
): Omit<RecommendationResponse, 'villages'> {
  const { preferences: p, sort, limit } = recommendationSchema.parse(input);
  const knownTags = new Map(tags.map((tag) => [tag.id, tag.name]));
  if (p.tagIds.some((id) => !knownTags.has(id))) throw new HttpError(400, '标签不存在');
  const weights = effectiveWeights(p);
  const meta: RecommendationResponse['meta'] = {
    effectiveWeights: weights,
    weightMode: p.weightMode,
    ruleVersion: RECOMMENDATION_RULE_VERSION,
    excludedInsufficientData: 0,
    excludedInsufficientResources: 0,
    excludedInvalidData: 0,
    filteredBudget: 0,
    filteredDistance: 0,
    totalCandidates: candidates.length,
    totalEligible: 0,
    returnedCount: 0,
    limit,
    runId: null,
  };
  const items: RecommendationResponse['items'] = [];
  const distances = new Map<number, number>();
  const lookup = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  for (const village of candidates) {
    const cost = village.averageCost,
      coordinates = village.coordinates;
    // 保留既有“资料完整才推荐”的规则；未知价格不参与预算匹配或价格评分。
    if (cost === null || coordinates === null) {
      meta.excludedInsufficientData++;
      continue;
    }
    const environment = village.environment;
    if (
      environment.status !== 'complete' ||
      environment.missingItems.length ||
      !validScore(environment.totalScore)
    ) {
      meta.excludedInsufficientData++;
      continue;
    }
    if (village.resourceScorePending) {
      meta.excludedInsufficientResources++;
      continue;
    }
    if (
      ![village.tourismScore, village.transportScore, village.accommodationScore].every(
        validScore,
      ) ||
      !Number.isFinite(cost) ||
      cost < 0 ||
      !Number.isFinite(coordinates.longitude) ||
      Math.abs(coordinates.longitude) > 180 ||
      !Number.isFinite(coordinates.latitude) ||
      Math.abs(coordinates.latitude) > 90
    ) {
      meta.excludedInvalidData++;
      continue;
    }
    const gap = budgetGap(cost, p);
    if (p.budgetMode === 'strict' && gap > 0) {
      meta.filteredBudget++;
      continue;
    }
    const distance = p.origin ? straightLineDistanceKm(p.origin, coordinates) : null;
    // 过滤和距离排序使用未舍入距离，避免边界与近距离错误。
    if (p.distanceLimitKm !== null && distance !== null && distance > p.distanceLimitKm) {
      meta.filteredDistance++;
      continue;
    }
    if (distance !== null) distances.set(village.id, distance);
    const matchedIds = p.tagIds.filter((id) => village.tagIds.includes(id)).sort((a, b) => a - b);
    const matchedTags = matchedIds.map((id) => knownTags.get(id)!);
    const scores: Record<ScoreKey, number> = {
      preference: p.tagIds.length ? (matchedIds.length / p.tagIds.length) * 100 : 50,
      tourism: village.tourismScore,
      environment: environment.totalScore,
      transport: village.transportScore,
      accommodation: village.accommodationScore,
      price: priceMatchScore(cost, p),
    };
    const keys = Object.keys(weights) as ScoreKey[];
    const scoreBreakdown = Object.fromEntries(
      keys.map((key) => [
        key,
        {
          score: round(scores[key]),
          weight: weights[key],
          contribution: round(scores[key] * weights[key]),
        },
      ]),
    ) as RecommendationResponse['items'][number]['scoreBreakdown'];
    const reasons = [
      matchedTags.length
        ? `符合${matchedTags.join('、')}偏好`
        : p.tagIds.length
          ? '兴趣匹配较少，可参考其他评分'
          : '尚未设置兴趣，兴趣匹配采用中性 50 分',
    ];
    const ecoLabel = environment.sourceType === 'demo' ? '演示生态评价' : '生态评价';
    if (environment.totalScore >= 90)
      reasons.push(`${ecoLabel}优秀（${environment.totalScore} 分）`);
    else if (environment.totalScore >= 80)
      reasons.push(`${ecoLabel}良好（${environment.totalScore} 分）`);
    if (village.tourismScore >= 90)
      reasons.push(
        `${village.sourceType === 'demo' ? '演示旅游资源评分' : '旅游资源评分'}较高（${village.tourismScore} 分）`,
      );
    if (village.accommodationScore >= 90)
      reasons.push(
        `${village.sourceType === 'demo' ? '演示住宿评分' : '住宿评分'}较高（${village.accommodationScore} 分）`,
      );
    reasons.push(
      gap > 0
        ? `${p.budgetMin !== null && cost < p.budgetMin ? '低于预算下限' : '超出预算上限'} ¥${round(gap)}，价格匹配 ${round(scores.price)} 分`
        : p.budgetMin === null && p.budgetMax === null
          ? `人均消费约 ¥${cost}，未限制预算`
          : '符合所选人均预算',
    );
    if (distance !== null) reasons.push(`距所选出发地直线约 ${distance.toFixed(1)} km，非道路里程`);
    items.push({
      villageId: village.id,
      totalScore: round(keys.reduce((sum, key) => sum + scores[key] * weights[key], 0)),
      scoreBreakdown,
      matchedTags,
      reasons,
      distanceKm: distance === null ? null : round(distance),
      scoreSources: {
        village: { sourceType: village.sourceType, updatedAt: village.updatedAt },
        environment: {
          sourceType: environment.sourceType,
          source: environment.source,
          updatedAt: environment.updatedAt,
          ruleVersion: environment.ruleVersion,
        },
      },
    });
  }
  items.sort((a, b) => {
    const va = lookup.get(a.villageId)!,
      vb = lookup.get(b.villageId)!;
    const difference =
      sort === 'price'
        ? va.averageCost! - vb.averageCost!
        : sort === 'environment'
          ? Number(vb.environment.totalScore) - Number(va.environment.totalScore)
          : sort === 'tourism'
            ? vb.tourismScore - va.tourismScore
            : sort === 'distance'
              ? distances.get(a.villageId)! - distances.get(b.villageId)!
              : b.totalScore - a.totalScore;
    return difference || a.villageId - b.villageId;
  });
  meta.totalEligible = items.length;
  const selected = items.slice(0, limit);
  meta.returnedCount = selected.length;
  return { items: selected, meta };
}

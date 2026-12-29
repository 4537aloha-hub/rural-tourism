import { METRIC_RULES } from '../../config/evaluation.js';
import type { MetricKey } from '../../types/evaluation.js';
import type { EnvironmentKey } from '../../types/tourism.js';
import { RAW_RULE_VERSION } from '../../config/evaluation.js';
import {
  ECO_DIMENSION_LABELS,
  ECO_EXPERIENCE_RANK_WEIGHTS,
  ECO_EXPERIENCE_RULES,
  ECO_STRENGTH_THRESHOLD,
} from './rules.js';
import type {
  EcoEvaluationInput,
  EcoEvaluationStatus,
  EcoEvidenceStatus,
  EcoExperienceInput,
  EcoExperienceResponse,
  EcoResourceInput,
  EcoStrength,
  PublicEcoDataSource,
} from './types.js';

const DIMENSIONS: readonly EnvironmentKey[] = [
  'air',
  'water',
  'soil',
  'ecology',
  'garbage',
  'agriculture',
];
const DIMENSION_METRICS: Readonly<Record<EnvironmentKey, MetricKey>> = {
  air: 'pm25',
  water: 'sewageTreatmentRate',
  soil: 'soilOrganicMatter',
  ecology: 'forestCoverageRate',
  garbage: 'harmlessWasteTreatmentRate',
  agriculture: 'agriculturalFilmRecoveryRate',
};
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const finiteScore = (score: unknown): score is number =>
  typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 100;
const parseUtcDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}(?:T.*Z)?$/.test(value)) return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  if (!Number.isFinite(date.getTime())) return null;
  if (value.length === 10 && date.toISOString().slice(0, 10) !== value) return null;
  return date;
};
const isDemoVillage = (village: EcoExperienceInput['village']) =>
  village.sourceType === 'demo' || village.provenance?.kind === 'demo';
const validVillageSource = (village: EcoExperienceInput['village']) =>
  village.provenance?.kind === 'real' &&
  village.provenance.reviewStatus === 'approved' &&
  village.provenance.verificationStatus === 'recorded';

function completeEvaluation(evaluation: EcoEvaluationInput): boolean {
  return (
    evaluation.id !== null &&
    Number.isInteger(evaluation.id) &&
    evaluation.id > 0 &&
    evaluation.status === 'complete' &&
    evaluation.missingItems.length === 0 &&
    finiteScore(evaluation.totalScore) &&
    DIMENSIONS.every((dimension) => finiteScore(evaluation.scores[dimension]))
  );
}

function currentEvaluation(evaluation: EcoEvaluationInput, now: Date): EcoEvaluationStatus | null {
  const recorded = parseUtcDate(evaluation.recordDate);
  const updated = parseUtcDate(evaluation.updatedAt);
  if (
    !recorded ||
    !updated ||
    updated.getTime() > now.getTime() ||
    recorded.getTime() > now.getTime()
  )
    return 'invalid-date';
  const ageDays = Math.floor((now.getTime() - recorded.getTime()) / 86400000);
  if (ageDays > ECO_STRENGTH_THRESHOLD.maximumEvaluationAgeDays) return 'stale';
  return null;
}

function realMetricEvidenceValid(
  input: EcoExperienceInput,
  evaluation: EcoEvaluationInput,
  now: Date,
) {
  const recorded = parseUtcDate(evaluation.recordDate);
  if (!recorded) return false;
  return DIMENSIONS.every((dimension) => {
    const metricKey = DIMENSION_METRICS[dimension];
    const metric = evaluation.metricEvidence?.[metricKey];
    const rule = METRIC_RULES[metricKey];
    const verified = metric?.verifiedOn ? parseUtcDate(metric.verifiedOn) : null;
    const observation = metric?.observationDate ? parseUtcDate(metric.observationDate) : null;
    return (
      metric !== undefined &&
      metric.verificationStatus === 'verified' &&
      metric.verifiedOn !== null &&
      !!verified &&
      verified.getTime() <= now.getTime() &&
      (!observation || (observation.getTime() <= recorded.getTime() && verified >= observation)) &&
      (metric.statisticalYear === null ||
        (metric.statisticalYear <= recorded.getUTCFullYear() &&
          verified.getUTCFullYear() >= metric.statisticalYear)) &&
      metric.spatialScope === 'village' &&
      metric.villageId === input.village.id &&
      metric.areaName === input.village.address &&
      (!!metric.sourceUrl || !!metric.materialRef) &&
      rule.dimension === dimension
    );
  });
}

function identifyStrengths(evaluation: EcoEvaluationInput): EcoStrength[] {
  return DIMENSIONS.map((dimension) => {
    const score = evaluation.scores[dimension]!;
    const otherMean =
      (DIMENSIONS.reduce((sum, key) => sum + evaluation.scores[key]!, 0) - score) /
      (DIMENSIONS.length - 1);
    return {
      dimension,
      label: ECO_DIMENSION_LABELS[dimension],
      score,
      leadOverOtherDimensions: round(score - otherMean),
    };
  })
    .filter(
      (strength) =>
        strength.score >= ECO_STRENGTH_THRESHOLD.minimumScore &&
        strength.leadOverOtherDimensions >= ECO_STRENGTH_THRESHOLD.minimumLeadOverOtherDimensions,
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.leadOverOtherDimensions - a.leadOverOtherDimensions ||
        DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(b.dimension),
    );
}

function evidenceStatus(resource: EcoResourceInput, villageIsDemo: boolean): EcoEvidenceStatus {
  if (resource.sourceType === 'demo' || resource.provenance?.kind === 'demo') return 'demo';
  if (resource.provenance?.kind === 'real') {
    if (resource.provenance.verificationStatus === 'needs-reverification')
      return 'needs-reverification';
    if (
      resource.provenance.reviewStatus === 'approved' &&
      resource.provenance.verificationStatus === 'recorded'
    )
      return 'verified';
    return 'unverified';
  }
  if (resource.provenancePresent) return 'unverified';
  return villageIsDemo ? 'demo' : 'source-missing';
}

function publicDataSource(
  resource: EcoResourceInput,
  status: EcoEvidenceStatus,
): PublicEcoDataSource {
  const provenance = resource.provenance;
  return {
    status,
    sources:
      status === 'verified' && provenance
        ? provenance.sources.map(({ title, publisher, collectedOn }) => ({
            title,
            publisher,
            collectedOn,
          }))
        : [],
    reviewStatus: provenance?.reviewStatus ?? null,
  };
}

function containsAny(text: string, terms: readonly string[]) {
  return terms.filter((term) => text.includes(term));
}

function resourceCurrentlyAvailable(resource: EcoResourceInput, now: Date) {
  if (resource.status !== 'active') return false;
  if (resource.resourceType !== 'activities') return true;
  const today = now.toISOString().slice(0, 10);
  return (
    !!resource.startDate &&
    !!resource.endDate &&
    resource.startDate <= today &&
    resource.endDate >= today
  );
}

function rankPair(
  strength: EcoStrength,
  matchedTerms: string[],
  evaluationDemo: boolean,
  evidence: EcoEvidenceStatus,
) {
  const factors = {
    dimensionScore: strength.score,
    dimensionLead: Math.min(100, strength.leadOverOtherDimensions * 2),
    resourceTextMatch: Math.min(100, 70 + Math.max(0, matchedTerms.length - 1) * 15),
    evaluationEvidence: evaluationDemo ? 60 : 100,
    resourceEvidence: evidence === 'verified' ? 100 : 60,
  };
  const matchRankScore = round(
    Object.entries(ECO_EXPERIENCE_RANK_WEIGHTS).reduce(
      (sum, [key, weight]) => sum + factors[key as keyof typeof factors] * weight,
      0,
    ),
  );
  return { matchRankScore, factors };
}

function strengthReason(strength: EcoStrength, demo: boolean) {
  return `${demo ? '演示' : ''}${strength.label}分项为${strength.score}分，较其余五项均值高${strength.leadOverOtherDimensions}分。`;
}

function matchedRecommendations(
  input: EcoExperienceInput,
  strengths: EcoStrength[],
  evaluationDemo: boolean,
  now: Date,
  limit: number,
): EcoExperienceResponse['recommendations'] {
  const villageDemo = isDemoVillage(input.village);
  const pairs: Array<{
    rule: (typeof ECO_EXPERIENCE_RULES)[number];
    resource: EcoResourceInput;
    strengths: EcoStrength[];
    terms: string[];
    evidence: EcoEvidenceStatus;
    rank: ReturnType<typeof rankPair>;
  }> = [];

  for (const resource of input.resources) {
    if (!resourceCurrentlyAvailable(resource, now)) continue;
    const evidence = evidenceStatus(resource, villageDemo);
    if (evidence !== 'verified' && !(villageDemo && evidence === 'demo')) continue;
    const text = `${resource.name} ${resource.description}`.normalize('NFKC').toLowerCase();
    for (const rule of ECO_EXPERIENCE_RULES) {
      if (!rule.resourceTypes.some((allowed) => allowed === resource.resourceType)) continue;
      if (rule.requiresAccessSafetyEvidence && resource.accessSafetyVerified !== true) continue;
      if (containsAny(text, rule.excludedKeywords).length) continue;
      const related = strengths.filter((strength) => rule.dimensions.includes(strength.dimension));
      if (!related.length) continue;
      const terms = containsAny(text, rule.keywords);
      if (!terms.length) continue;
      const strongest = related[0]!;
      pairs.push({
        rule,
        resource,
        strengths: related,
        terms,
        evidence,
        rank: rankPair(strongest, terms, evaluationDemo, evidence),
      });
    }
  }

  pairs.sort(
    (a, b) =>
      b.rank.matchRankScore - a.rank.matchRankScore ||
      b.terms.length - a.terms.length ||
      b.strengths[0]!.score - a.strengths[0]!.score ||
      a.resource.resourceType.localeCompare(b.resource.resourceType) ||
      a.resource.id - b.resource.id ||
      a.rule.id.localeCompare(b.rule.id),
  );

  const seen = new Set<string>();
  const output: EcoExperienceResponse['recommendations'] = [];
  for (const pair of pairs) {
    const resourceKey = `${pair.resource.resourceType}:${pair.resource.id}`;
    if (seen.has(resourceKey)) continue;
    seen.add(resourceKey);
    const reasons = [
      strengthReason(pair.strengths[0]!, evaluationDemo),
      `已登记的${pair.resource.resourceType === 'scenic-spots' ? '景点' : '活动'}“${pair.resource.name}”与规则词项“${pair.terms.join('、')}”相符。`,
      pair.evidence === 'demo'
        ? '该资源为演示数据，不代表真实开放或实际举办。'
        : '该资源来源已核验，当前记录状态为可用。',
    ];
    if (pair.rule.caution) reasons.push(pair.rule.caution);
    output.push({
      experienceType: { id: pair.rule.id, name: pair.rule.name },
      resourceId: pair.resource.id,
      resourceType: pair.resource.resourceType,
      resourceName: pair.resource.name,
      relatedDimensions: pair.strengths,
      recommendationReason: reasons.join(''),
      evidenceStatus: pair.evidence,
      dataSource: publicDataSource(pair.resource, pair.evidence),
      availability: 'active',
      ranking: pair.rank,
    });
    if (output.length >= limit) break;
  }
  return output;
}

function resourceEvidenceSummary(
  resources: EcoResourceInput[],
  villageIsDemo: boolean,
  truncated: boolean,
): EcoExperienceResponse['resourceEvidenceSummary'] {
  const summary = {
    active: 0,
    unavailable: 0,
    verified: 0,
    demo: 0,
    unverified: 0,
    missingSource: 0,
    needsReverification: 0,
    truncated,
  };
  for (const resource of resources) {
    if (resource.status === 'active') summary.active++;
    else summary.unavailable++;
    const status = evidenceStatus(resource, villageIsDemo);
    if (status === 'verified') summary.verified++;
    else if (status === 'demo') summary.demo++;
    else if (status === 'source-missing') summary.missingSource++;
    else if (status === 'needs-reverification') summary.needsReverification++;
    else summary.unverified++;
  }
  return summary;
}

export function recommendEcoExperiences(
  input: EcoExperienceInput,
  options: { now?: Date; limit?: number } = {},
): EcoExperienceResponse {
  const now = options.now ?? new Date();
  const limit = options.limit ?? 20;
  const evaluation = input.evaluation;
  const villageDemo = isDemoVillage(input.village);
  const isDemo = villageDemo || evaluation?.sourceType === 'demo';
  const realSourceVerified =
    !!evaluation &&
    !isDemo &&
    evaluation.sourceType !== 'demo' &&
    evaluation.source.trim().length > 0 &&
    evaluation.ruleVersion === RAW_RULE_VERSION &&
    evaluation.inputMode === 'raw' &&
    validVillageSource(input.village) &&
    realMetricEvidenceValid(input, evaluation, now);
  const empty = (status: EcoEvaluationStatus): EcoExperienceResponse => ({
    villageId: input.village.id,
    evaluationStatus: status,
    isDemo,
    evaluation: {
      id: evaluation?.id ?? null,
      recordDate: evaluation?.recordDate || null,
      updatedAt: evaluation?.updatedAt || null,
      sourceType: evaluation?.sourceType ?? null,
      source: evaluation?.source || null,
      ruleVersion: evaluation?.ruleVersion || null,
      evidenceStatus: isDemo
        ? 'demo'
        : !evaluation?.source
          ? 'source-missing'
          : realSourceVerified
            ? 'verified'
            : 'unverified',
    },
    strengths: [],
    recommendations: [],
    resourceEvidenceSummary: resourceEvidenceSummary(
      input.resources,
      villageDemo,
      input.resourcesTruncated,
    ),
    generatedAt: now.toISOString(),
  });

  if (!evaluation) return empty('missing-evaluation');
  if (!completeEvaluation(evaluation)) return empty('insufficient-data');
  const dateStatus = currentEvaluation(evaluation, now);
  if (dateStatus) return empty(dateStatus);

  if (villageDemo) {
    if (evaluation.sourceType !== 'demo') return empty('unverified-source');
    if (evaluation.ruleVersion !== 'eco-demo-v1') return empty('unsupported-version');
  } else {
    if (evaluation.ruleVersion !== RAW_RULE_VERSION || evaluation.inputMode !== 'raw')
      return empty('unsupported-version');
    if (
      evaluation.sourceType === 'demo' ||
      !validVillageSource(input.village) ||
      !realMetricEvidenceValid(input, evaluation, now) ||
      !evaluation.source.trim()
    )
      return empty('unverified-source');
  }

  const strengths = identifyStrengths(evaluation);
  if (!strengths.length) return empty('no-strengths');
  const evaluationDemo = villageDemo || evaluation.sourceType === 'demo';
  const recommendations = matchedRecommendations(input, strengths, evaluationDemo, now, limit);
  const base = empty(evaluationDemo ? 'demo' : 'ready');
  base.evaluation.evidenceStatus = evaluationDemo ? 'demo' : 'verified';
  base.strengths = strengths;
  base.recommendations = recommendations;
  return base;
}

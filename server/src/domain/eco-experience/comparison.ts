import { ECO_DIMENSION_LABELS } from './rules.js';
import { ECO_PREFERENCE_RERANK } from './preferenceReranker.js';
import type { EcoExperienceInput, EcoExperienceResponse } from './types.js';
import type { EnvironmentKey } from '../../types/tourism.js';

const DIMENSIONS: readonly EnvironmentKey[] = [
  'air',
  'water',
  'soil',
  'ecology',
  'garbage',
  'agriculture',
];

export type EcoComparisonStatus =
  | 'comparable'
  | 'insufficient-data'
  | 'demo-data'
  | 'evaluation-version-mismatch'
  | 'evaluation-date-mismatch';

export interface EcoComparisonEntry {
  villageId: number;
  villageName: string;
  available: boolean;
  input?: EcoExperienceInput;
  experience?: EcoExperienceResponse;
}

function usableScores(entry: EcoComparisonEntry) {
  const evaluation = entry.input?.evaluation;
  const result = entry.experience;
  if (
    !entry.available ||
    !evaluation ||
    !result ||
    result.isDemo ||
    !['ready', 'no-strengths'].includes(result.evaluationStatus) ||
    result.evaluation.evidenceStatus !== 'verified' ||
    evaluation.status !== 'complete' ||
    evaluation.missingItems.length !== 0 ||
    evaluation.sourceType === 'demo' ||
    !evaluation.source.trim() ||
    !Number.isFinite(evaluation.totalScore) ||
    result.evaluation.ruleVersion !== evaluation.ruleVersion ||
    result.evaluation.recordDate !== evaluation.recordDate
  )
    return null;
  const values = Object.fromEntries(
    DIMENSIONS.map((key) => [key, evaluation.scores[key]]),
  ) as Record<EnvironmentKey, number | null>;
  return DIMENSIONS.every(
    (key) =>
      typeof values[key] === 'number' &&
      Number.isFinite(values[key]) &&
      values[key]! >= 0 &&
      values[key]! <= 100,
  )
    ? (values as Record<EnvironmentKey, number>)
    : null;
}

function safeExperiences(result: EcoExperienceResponse | undefined) {
  if (!result) return [];
  const seen = new Set<string>();
  return result.recommendations.flatMap((item) => {
    if (
      item.availability !== 'active' ||
      (item.evidenceStatus !== 'verified' && item.evidenceStatus !== 'demo')
    )
      return [];
    const key = `${item.resourceType}:${item.resourceId}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [
      {
        experienceType: item.experienceType,
        resourceId: item.resourceId,
        resourceType: item.resourceType,
        resourceName: item.resourceName,
        relatedDimensions: item.relatedDimensions.map((dimension) => ({
          dimension: dimension.dimension,
          label: dimension.label,
        })),
        recommendationReason: item.recommendationReason,
        evidenceStatus: item.evidenceStatus,
        dataSource: item.dataSource,
      },
    ];
  });
}

function comparisonStatus(entries: EcoComparisonEntry[]): {
  status: EcoComparisonStatus;
  reason: string;
} {
  const available = entries.filter((entry) => entry.available);
  if (available.length < 2)
    return { status: 'insufficient-data', reason: '至少需要两个可用乡村，才能比较生态评价。' };
  if (available.some((entry) => entry.experience?.isDemo))
    return {
      status: 'demo-data',
      reason: '选择中含演示生态资料；可以查看演示资源主题，但不能据此比较真实生态优势。',
    };
  if (available.some((entry) => !usableScores(entry)))
    return {
      status: 'insufficient-data',
      reason: '至少一个乡村的生态评分、完整性或来源证据不足，生态维度不可直接比较。',
    };
  const versions = new Set(available.map((entry) => entry.input!.evaluation!.ruleVersion));
  if (versions.size !== 1)
    return {
      status: 'evaluation-version-mismatch',
      reason: '生态评价规则版本不同，生态维度不可直接比较。',
    };
  const dates = new Set(available.map((entry) => entry.input!.evaluation!.recordDate));
  if (dates.size !== 1)
    return {
      status: 'evaluation-date-mismatch',
      reason: '生态评价日期不同，生态维度不可直接比较。',
    };
  return { status: 'comparable', reason: '评价来源、规则版本和日期一致，可比较六维分项。' };
}

function preferenceConclusion(
  entries: EcoComparisonEntry[],
  preferenceNames: string[],
  status: EcoComparisonStatus,
) {
  if (!preferenceNames.length)
    return '当前未设置兴趣偏好；这里只展示可用生态优势与体验资源，不判断哪个乡村更适合。';

  const configured = ECO_PREFERENCE_RERANK.interests as Readonly<Record<string, readonly string[]>>;
  const mapped = preferenceNames.filter((name) => configured[name]);
  const unmapped = preferenceNames.filter((name) => !configured[name]);
  if (!mapped.length) {
    return `你偏好${preferenceNames.join('、')}，但当前没有经过适用性核验的对应生态体验映射，因此不判定偏好适配赢家。`;
  }
  if (status !== 'comparable')
    return `当前偏好为${preferenceNames.join('、')}；由于生态评价${status === 'demo-data' ? '含演示数据' : '不可直接比较'}，只列出实际匹配资源，不判断哪个乡村更符合偏好。`;

  const relevantIds = new Set(mapped.flatMap((name) => configured[name]));
  const available = entries.filter((entry) => entry.available);
  const counts = available.map((entry) => {
    const matchedIds = new Set(
      safeExperiences(entry.experience)
        .filter((experience) => relevantIds.has(experience.experienceType.id))
        .map((experience) => experience.experienceType.id),
    );
    return {
      entry,
      count: mapped.filter((name) =>
        safeExperiences(entry.experience).some((experience) =>
          configured[name]!.includes(experience.experienceType.id),
        ),
      ).length,
      matchedIds,
    };
  });
  const maximum = Math.max(0, ...counts.map((item) => item.count));
  const leaders = counts.filter((item) => item.count === maximum && maximum > 0);
  const realVerified = available.every(
    (entry) =>
      !entry.experience?.isDemo &&
      safeExperiences(entry.experience).every(
        (experience) => experience.evidenceStatus === 'verified',
      ),
  );
  if (leaders.length === 1 && realVerified) {
    const winner = leaders[0]!;
    const names = [...winner.matchedIds]
      .map(
        (id) =>
          safeExperiences(winner.entry.experience).find((item) => item.experienceType.id === id)
            ?.experienceType.name,
      )
      .filter((name): name is string => !!name);
    const caveat = unmapped.length
      ? ` ${unmapped.join('、')}偏好没有经过适用性核验的体验映射。`
      : '';
    return `按已核验的${names.join('、')}体验资源覆盖，${winner.entry.villageName}与当前偏好更匹配；这只表示主题资源匹配，不代表体验质量或安全。${caveat}`;
  }
  if (maximum === 0)
    return `你偏好${preferenceNames.join('、')}，但当前没有匹配的已核验生态体验资源，不判定偏好适配赢家。`;
  return `你偏好${preferenceNames.join('、')}。各乡村都存在可匹配的生态体验主题，类型各有不同；现有证据不足以判定唯一更合适的乡村。`;
}

/** 对比只复用12A输出与原始已计算分项，不重算六维分数或综合分。 */
export function buildEcoExperienceComparison(
  entries: EcoComparisonEntry[],
  preferenceNames: string[],
) {
  const state = comparisonStatus(entries);
  const available = entries.filter((entry) => entry.available);
  const dimensions =
    state.status === 'comparable'
      ? DIMENSIONS.map((dimension) => {
          const values = available.map((entry) => ({
            villageId: entry.villageId,
            villageName: entry.villageName,
            score: usableScores(entry)![dimension],
          }));
          const scores = values.map((value) => value.score);
          return {
            dimension,
            label: ECO_DIMENSION_LABELS[dimension],
            values,
            spread:
              Math.round((Math.max(...scores) - Math.min(...scores) + Number.EPSILON) * 100) / 100,
          };
        })
      : [];

  const villages = entries.map((entry) => {
    const result = entry.experience;
    const experiences = safeExperiences(result);
    const mappedNames = preferenceNames.filter(
      (name) =>
        (ECO_PREFERENCE_RERANK.interests as Readonly<Record<string, readonly string[]>>)[name],
    );
    const interests = ECO_PREFERENCE_RERANK.interests as Readonly<
      Record<string, readonly string[]>
    >;
    const matchedInterests = mappedNames.filter((name) =>
      experiences.some((experience) => interests[name]!.includes(experience.experienceType.id)),
    );
    return {
      villageId: entry.villageId,
      villageName: entry.villageName,
      available: entry.available,
      evaluationStatus: result?.evaluationStatus ?? 'missing-evaluation',
      isDemo: result?.isDemo ?? false,
      recordDate: result?.evaluation.recordDate ?? null,
      ruleVersion: result?.evaluation.ruleVersion ?? null,
      evaluationEvidenceStatus: result?.evaluation.evidenceStatus ?? 'source-missing',
      strengths: result?.strengths ?? [],
      experiences,
      matchedInterests,
    };
  });
  const limitations = [
    state.reason,
    '生态评价分数不证明景点开放、活动安全、食品安全或游客适用性。',
  ];
  if (preferenceNames.some((name) => name === '亲子'))
    limitations.push('现有资源没有儿童适用性核验字段，亲子偏好不用于判断活动适配。');

  return {
    status: state.status,
    statusReason: state.reason,
    preferenceNames,
    dimensions,
    villages,
    preferenceConclusion: preferenceConclusion(entries, preferenceNames, state.status),
    limitations: [...new Set(limitations)],
  };
}

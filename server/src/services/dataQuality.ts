import { METRIC_KEYS } from '../config/evaluation.js';
import { publicProvenance, provenanceReviewState } from './provenance.js';
import { assertTrustedEnvironmentInput } from './environmentEvidence.js';
import { environmentInputSchema } from '../validators/evaluation.js';
import {
  qualityStates,
  type DataQualityQuery,
  type QualityState,
  type QualityType,
} from '../validators/dataQuality.js';

export type QualityRow = Record<string, unknown> & { id: number };
export interface QualityCheck {
  key: string;
  type: QualityType;
  state: QualityState;
  fields: string[];
  message: string;
  resourceId?: number;
  reviewStatus?: 'pending' | 'approved' | 'rejected';
}
export interface QualitySnapshot {
  village: QualityRow;
  raw?: QualityRow;
  score?: QualityRow;
  resources: (QualityRow & { resourceKind: string })[];
}
const decode = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};
const text = (value: unknown) => typeof value === 'string' && !!value.trim();
export function qualityKind(row: QualityRow): 'real' | 'demo' {
  const value = decode(row.data_provenance);
  if (
    value &&
    typeof value === 'object' &&
    'kind' in value &&
    ['real', 'demo'].includes(String(value.kind))
  )
    return value.kind as 'real' | 'demo';
  return row.source_type === 'demo' ? 'demo' : 'real';
}
const issue = (state: QualityState) => !['verified', 'not-applicable'].includes(state);
const reviewStatus = (row: QualityRow) => {
  try {
    return provenanceReviewState(row).status;
  } catch {
    return 'pending' as const;
  }
};

export function inspectVillage(snapshot: QualitySnapshot) {
  const { village, resources } = snapshot;
  const kind = qualityKind(village);
  const real = kind === 'real';
  // 与现有公共来源映射一致：正文变化会使原核实日期失效。
  const provenance = publicProvenance(village);
  const provenanceVerified =
    provenance?.kind === 'real' && provenance.verificationStatus === 'recorded';
  const checks: QualityCheck[] = [];
  const add = (
    key: string,
    type: QualityType,
    state: QualityState,
    fields: string[],
    message: string,
    resourceId?: number,
  ) =>
    checks.push({
      key,
      type,
      state,
      fields,
      message,
      ...(resourceId === undefined ? {} : { resourceId }),
    });

  const absent = (value: unknown) => value === null || value === undefined || value === '';
  const lngMissing = absent(village.longitude),
    latMissing = absent(village.latitude);
  const lng = lngMissing ? null : Number(village.longitude),
    lat = latMissing ? null : Number(village.latitude);
  if (lngMissing && latMissing)
    add(
      'coordinates',
      'coordinates',
      'missing',
      ['longitude', 'latitude'],
      '经纬度缺失，继续保留NULL，未提供位置。',
    );
  else if (lngMissing || latMissing)
    add(
      'coordinates',
      'coordinates',
      'incomplete',
      ['longitude', 'latitude'],
      '经纬度不成对，须核实后成对维护。',
    );
  else if (
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    Math.abs(lng!) > 180 ||
    Math.abs(lat!) > 90 ||
    (lng === 0 && lat === 0)
  )
    add(
      'coordinates',
      'coordinates',
      'incomplete',
      ['longitude', 'latitude'],
      '坐标越界、非法或为疑似占位(0,0)，不得用于真实定位。',
    );
  else
    add(
      'coordinates',
      'coordinates',
      !real
        ? 'not-applicable'
        : provenanceVerified &&
            provenance?.coordinateSystem === 'gcj02' &&
            text(provenance.coordinateNote)
          ? 'verified'
          : 'pending-review',
      ['longitude', 'latitude', 'data_provenance.coordinateSystem'],
      !real
        ? '演示坐标，不作真实位置核实结论。'
        : '已有坐标；须具备有效核实记录、GCJ-02坐标系及位置说明。',
    );

  const gallery = decode(village.gallery);
  const imageState: QualityState = !real
    ? 'not-applicable'
    : provenanceVerified &&
        ['field-photo', 'licensed'].includes(provenance!.imageType) &&
        text(provenance!.imageCredit) &&
        text(provenance!.imageLicense)
      ? 'verified'
      : 'pending-review';
  add(
    'cover',
    'images',
    text(village.cover) ? imageState : 'missing',
    ['cover'],
    text(village.cover)
      ? '已有封面；真实图片须核实来源及使用许可，地址存在不证明授权或可访问。'
      : '乡村封面缺失，使用现有缺图占位。',
  );
  add(
    'gallery',
    'images',
    !Array.isArray(gallery)
      ? 'incomplete'
      : gallery.length === 0
        ? 'missing'
        : gallery.every(text)
          ? imageState
          : 'incomplete',
    ['gallery'],
    !Array.isArray(gallery)
      ? '相册格式异常。'
      : gallery.length === 0
        ? '乡村相册缺失，不以演示图补齐。'
        : '已有相册；逐图真实性与授权仍需人工核对，本检查不联网探测图片。',
  );

  add(
    'provenance',
    'provenance',
    !real
      ? 'not-applicable'
      : provenanceVerified
        ? 'verified'
        : provenance
          ? 'pending-review'
          : village.data_provenance == null
            ? 'missing'
            : 'incomplete',
    ['data_provenance'],
    !real
      ? '演示资料与真实资料分开统计，不适用真实来源核实。'
      : !provenance
        ? '来源缺失或结构不完整，需使用已有来源编辑器补充。'
        : provenance.verificationStatus === 'needs-reverification'
          ? '正文或来源已变化，原核实记录失效，需要重新核实。'
          : provenanceVerified
            ? '存在与当前资料匹配的来源及核实记录；不代表系统自动验证了外部事实。'
            : '已有来源，但尚无有效核实记录。',
  );

  const raw =
    snapshot.raw && (!real || snapshot.raw.source_type !== 'demo') ? snapshot.raw : undefined;
  let rawState: QualityState = 'missing';
  let rawMessage = '无可用生态指标记录，不能生成真实综合评分。';
  if (raw) {
    const parsed = environmentInputSchema.safeParse({
      mode: 'raw',
      metrics: decode(raw.raw_metrics),
      sourceType: raw.source_type,
      source: raw.source,
      recordDate: raw.record_date,
    });
    if (!parsed.success || parsed.data.mode !== 'raw') {
      rawState = 'incomplete';
      rawMessage = '最新生态指标的数值、单位、时间或来源结构不完整，需核对。';
    } else {
      try {
        assertTrustedEnvironmentInput(
          {
            id: village.id,
            address: String(village.address ?? ''),
            source_type: String(village.source_type),
            data_provenance: village.data_provenance,
          },
          parsed.data,
        );
        rawState = METRIC_KEYS.some(
          (key) => parsed.data.mode === 'raw' && parsed.data.metrics[key].value === null,
        )
          ? 'incomplete'
          : real
            ? 'verified'
            : 'not-applicable';
        rawMessage =
          rawState === 'incomplete'
            ? '生态指标存在缺失维度，NULL不是0。'
            : real
              ? '最新指标通过现有来源与数值校验。'
              : '演示指标不作为真实乡村监测结果。';
      } catch {
        rawState = 'pending-review';
        rawMessage = '生态指标来源尚未满足本村范围及核实要求，不可作为正式评分依据。';
      }
    }
  }
  add(
    'environment-data',
    'environment-data',
    rawState,
    ['environmental_data.raw_metrics'],
    rawMessage,
  );
  const score =
    snapshot.score && (!real || snapshot.score.source_type !== 'demo') ? snapshot.score : undefined;
  const total = score?.total_score;
  const complete =
    score?.status === 'complete' &&
    total !== null &&
    total !== undefined &&
    Number.isFinite(Number(total)) &&
    Number(total) >= 0 &&
    Number(total) <= 100 &&
    ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'].every((key) => {
      const value = score[`${key}_score`];
      return (
        value !== null &&
        value !== undefined &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0 &&
        Number(value) <= 100
      );
    });
  const scoreTrusted =
    rawState === 'verified' && raw !== undefined && score?.raw_data_id === raw.id;
  add(
    'environment-score',
    'environment-score',
    !complete
      ? 'incomplete'
      : !real
        ? 'not-applicable'
        : scoreTrusted
          ? 'verified'
          : 'pending-review',
    ['environmental_scores.status', 'environmental_scores.total_score'],
    !complete
      ? '生态评分为数据不足（insufficient-data）或存在不完整字段，综合评分不补0。'
      : !real
        ? '演示评分保留，不作为真实监测。'
        : scoreTrusted
          ? '评分完整且关联当前最新、已通过来源校验的指标记录。'
          : '已有评分但未关联当前最新、已通过质量检查的指标，请核对评分依据；本页不重算或修改评分。',
  );

  if (!resources.length)
    add(
      'resource-source',
      'resource-source',
      'not-applicable',
      ['resources'],
      '没有已有旅游资源记录，不据此断言村庄没有资源，也不凭空生成记录。',
    );
  for (const resource of resources) {
    const source = publicProvenance(resource);
    const state: QualityState = !real
      ? 'not-applicable'
      : !source
        ? resource.data_provenance == null
          ? 'missing'
          : 'incomplete'
        : resource.source_type === 'demo' ||
            source.kind !== 'real' ||
            source.verificationStatus !== 'recorded'
          ? 'pending-review'
          : 'verified';
    add(
      `${resource.resourceKind}:${resource.id}`,
      'resource-source',
      state,
      [`${resource.resourceKind}.data_provenance`],
      `${String(resource.name ?? resource.title ?? '旅游资源')} #${resource.id}：${!source ? '来源缺失或不完整' : state === 'verified' ? '有有效来源核实记录' : !real ? '演示资源，不作真实来源核实' : '来源待审核或需要重新核实'}。`,
      resource.id,
    );
    checks.at(-1)!.reviewStatus = reviewStatus(resource);
  }
  return {
    id: village.id,
    name: String(village.name),
    address: String(village.address),
    kind,
    reviewStatus: reviewStatus(village),
    checks,
  };
}

export function summarizeQuality(snapshots: QualitySnapshot[], query: DataQualityQuery) {
  const all = snapshots.map(inspectVillage);
  const scoped = all.filter((item) => query.villageId === undefined || item.id === query.villageId);
  const summaryFor = (kind: 'real' | 'demo') => {
    const villages = scoped.filter((item) => item.kind === kind);
    const checks = villages.flatMap((item) => item.checks);
    return {
      villages: villages.length,
      issues: checks.filter((check) => issue(check.state)).length,
      byStatus: Object.fromEntries(
        qualityStates.map((state) => [
          state,
          checks.filter((check) => check.state === state).length,
        ]),
      ),
    };
  };
  const filtered = scoped
    .filter((item) => query.kind === 'all' || item.kind === query.kind)
    .map((item) => ({
      ...item,
      checks: item.checks.filter(
        (check) =>
          (query.problemType === 'all' || check.type === query.problemType) &&
          (query.checkStatus === 'all' || check.state === query.checkStatus),
      ),
    }))
    .filter((item) => item.checks.length > 0);
  return {
    items: filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
    summary: { real: summaryFor('real'), demo: summaryFor('demo') },
    villages: all.map(({ id, name, kind }) => ({ id, name, kind })),
    generatedAt: new Date().toISOString(),
  };
}

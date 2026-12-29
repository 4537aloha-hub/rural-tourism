import type { QualityState, QualityType } from '../types/dataQuality';
import type { Role, Rules } from '../types/admin';

export const SCORE_LEVEL_META = [
  { key: 'excellent', label: '优秀', range: '90–100', min: 90, color: '#1b4332', tagType: 'success' as const },
  { key: 'good', label: '良好', range: '80–89', min: 80, color: '#2d6a4f', tagType: 'success' as const },
  { key: 'fair', label: '一般', range: '70–79', min: 70, color: '#b88628', tagType: 'warning' as const },
  { key: 'low', label: '偏低', range: '< 70', min: 0, color: '#c45b47', tagType: 'danger' as const },
];

export function getScoreLevel(score: number | null | undefined): {
  key: 'excellent' | 'good' | 'fair' | 'low' | 'missing';
  label: string;
  color: string;
  tagType: 'success' | 'warning' | 'danger' | 'info';
} {
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return { key: 'missing', label: '待补录', color: '#8d9991', tagType: 'info' };
  }
  if (score >= 90) return { key: 'excellent', label: '优秀', color: '#1b4332', tagType: 'success' };
  if (score >= 80) return { key: 'good', label: '良好', color: '#2d6a4f', tagType: 'success' };
  if (score >= 70) return { key: 'fair', label: '一般', color: '#b88628', tagType: 'warning' };
  if (score >= 60) return { key: 'low', label: '较差', color: '#c96a3a', tagType: 'danger' };
  return { key: 'low', label: '偏低', color: '#c45b47', tagType: 'danger' };
}

export function normalizeRawMetricScore(
  value: number | null | undefined,
  metric: Rules['raw']['metrics'][string],
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < metric.minimum || value > metric.maximum) return null;
  if (metric.best === metric.worst) return null;
  const raw = ((value - metric.worst) / (metric.best - metric.worst)) * 100;
  return Math.round(Math.max(0, Math.min(100, raw)) * 100) / 100;
}

export const FIELD_BUSINESS_NAMES: Record<string, string> = {
  longitude: '经度坐标',
  latitude: '纬度坐标',
  'longitude,latitude': '地理经纬度',
  cover: '封面主图',
  gallery: '图文相册',
  'cover,gallery': '封面与相册',
  address: '详细地址',
  subtitle: '乡村副标题',
  introduction: '乡村简介',
  averageCost: '人均消费参考',
  average_cost: '人均消费参考',
  season: '适宜季节',
  openingHours: '开放时间',
  opening_hours: '开放时间',
  data_provenance: '资料来源档案',
  provenance: '资料来源档案',
  'data_provenance.sources': '来源凭证材料',
  'data_provenance.verifiedOn': '核实日期',
  'data_provenance.coordinateSystem': '坐标系标注',
  'data_provenance.imageLicense': '图片授权说明',
  'environmental_data.raw_metrics': '生态六项原始指标',
  'environmental_scores.total_score': '生态综合评分',
  environmental_data: '生态原始指标',
  environmental_scores: '生态综合评分',
  pm25: 'PM2.5 浓度',
  sewageTreatmentRate: '污水处理率',
  soilOrganicMatter: '土壤有机质质量分数',
  forestCoverageRate: '森林覆盖率',
  harmlessWasteTreatmentRate: '垃圾无害化处理率',
  agriculturalFilmRecoveryRate: '农膜回收率',
  resource_provenance: '旅游资源来源凭证',
  reviewStatus: '来源审核状态',
  review_status: '来源审核状态',
};

export function translateFieldName(field: string): string {
  const key = field.trim();
  if (FIELD_BUSINESS_NAMES[key]) return FIELD_BUSINESS_NAMES[key];
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(FIELD_BUSINESS_NAMES)) {
    if (k.toLowerCase() === lower) return v;
  }
  if (lower.includes('longitude') || lower.includes('latitude')) return '地理坐标';
  if (lower.includes('raw_metrics') || lower.includes('environment')) return '生态监测指标';
  if (lower.includes('total_score')) return '生态综合评分';
  if (lower.includes('provenance') || lower.includes('source')) return '资料来源凭证';
  if (lower.includes('cover') || lower.includes('image') || lower.includes('gallery')) return '封面与相册';
  if (lower.includes('price') || lower.includes('cost')) return '消费与价格信息';
  return '基础资料项';
}

export function translateQualityDescription(check: {
  type: QualityType;
  state: QualityState;
  fields: string[];
  message: string;
}): string {
  const cleanFields = Array.from(new Set(check.fields.map(translateFieldName)));
  const fieldSummary = cleanFields.length ? `（涉及：${cleanFields.join('、')}）` : '';

  if (check.state === 'verified') {
    const okMap: Record<QualityType, string> = {
      coordinates: '地理经纬度已完整录入并核验',
      images: '封面主图与乡村相册已完整配置',
      provenance: '乡村资料来源凭证齐全并已通过核实',
      'environment-data': '生态六项核心监测指标已录入齐全',
      'environment-score': '已完成生态综合评分核算',
      'resource-source': '在用旅游资源的来源信息已核实',
    };
    return okMap[check.type];
  }

  if (check.state === 'not-applicable') {
    return '该项暂不适用当前样本类型';
  }

  const issueMap: Record<QualityType, string> = {
    coordinates: `尚未补全准确的地理经纬度坐标，影响地图定位与周边推荐${fieldSummary}`,
    images: `缺少展示封面主图或相册素材，游客端将展示默认山水封面${fieldSummary}`,
    provenance:
      check.state === 'pending-review'
        ? `已提交资料来源凭证，等待管理员完成人工核验${fieldSummary}`
        : `缺少可追溯的资料来源记录或核实说明，建议补充官方或实地凭证${fieldSummary}`,
    'environment-data': `生态六项核心指标存在未填项，补齐后可自动生成完整生态评分${fieldSummary}`,
    'environment-score': `尚未生成有效的生态综合评分，请先补录生态指标或录入分项评分${fieldSummary}`,
    'resource-source':
      check.state === 'pending-review'
        ? `部分旅游资源的来源凭证待审核，请核对后通过${fieldSummary}`
        : `部分景点、民宿或美食缺少价格与资料来源说明${fieldSummary}`,
  };
  return issueMap[check.type];
}

export const QUALITY_STATE_META: Record<
  QualityState,
  { label: string; tagType: 'danger' | 'warning' | 'success' | 'info' }
> = {
  missing: { label: '字段缺失', tagType: 'danger' },
  'pending-review': { label: '来源待审核', tagType: 'warning' },
  incomplete: { label: '生态/数据不完整', tagType: 'warning' },
  verified: { label: '已核实', tagType: 'success' },
  'not-applicable': { label: '暂不适用', tagType: 'info' },
};

export const AUDIT_ACTION_META: Record<
  string,
  { label: string; category: string; tagType: 'success' | 'warning' | 'danger' | 'info' | 'primary' }
> = {
  'village.save': { label: '保存乡村档案', category: '乡村维护', tagType: 'primary' },
  'village.create': { label: '新建乡村档案', category: '乡村维护', tagType: 'success' },
  'village.update': { label: '更新乡村档案', category: '乡村维护', tagType: 'primary' },
  'village.status': { label: '变更乡村启停状态', category: '乡村维护', tagType: 'warning' },
  'resource.save': { label: '新增旅游资源', category: '资源维护', tagType: 'success' },
  'resource.update': { label: '更新旅游资源', category: '资源维护', tagType: 'primary' },
  'resource.delete': { label: '删除旅游资源', category: '资源维护', tagType: 'danger' },
  'activity.save': { label: '维护乡野活动', category: '活动与评价', tagType: 'primary' },
  'activity.create': { label: '新增乡野活动', category: '活动与评价', tagType: 'success' },
  'activity.update': { label: '更新乡野活动', category: '活动与评价', tagType: 'primary' },
  'review.moderate': { label: '审核游客评价', category: '活动与评价', tagType: 'warning' },
  'review.approve': { label: '通过游客评价', category: '活动与评价', tagType: 'success' },
  'review.reject': { label: '驳回游客评价', category: '活动与评价', tagType: 'danger' },
  'provenance.save': { label: '更新资料来源', category: '来源核验', tagType: 'info' },
  'provenance.review': { label: '审核资料来源', category: '来源核验', tagType: 'success' },
  'quality.fix': { label: '一键质检修复', category: '数据质检', tagType: 'success' },
  'environment.record': { label: '录入生态评价', category: '评价核算', tagType: 'success' },
  'environment.recalculate': { label: '重算生态评分', category: '评价核算', tagType: 'info' },
  'resource.evaluate': { label: '录入旅游资源评分', category: '评价核算', tagType: 'success' },
  'user.create': { label: '创建管理员账号', category: '账号授权', tagType: 'success' },
  'user.status': { label: '变更账号状态', category: '账号授权', tagType: 'warning' },
  'grant.add': { label: '分配乡村管理权限', category: '账号授权', tagType: 'primary' },
  'grant.remove': { label: '移除乡村管理权限', category: '账号授权', tagType: 'danger' },
};

export function translateAuditAction(action: string) {
  return (
    AUDIT_ACTION_META[action] ?? {
      label: '业务数据变更',
      category: '系统管理',
      tagType: 'info' as const,
    }
  );
}

const ENTITY_TYPE_LABELS: Record<string, string> = {
  village: '乡村',
  villages: '乡村',
  'scenic-spots': '景点',
  scenic_spot: '景点',
  homestays: '民宿',
  homestay: '民宿',
  foods: '美食',
  food: '美食',
  resource: '旅游资源',
  activity: '乡野活动',
  activities: '乡野活动',
  review: '游客评价',
  user: '账号',
  users: '账号',
  grant: '乡村授权',
  environment: '生态评价',
  resource_evaluation: '旅游资源评价',
  provenance: '资料来源',
};

export function formatAuditTarget(
  entityType: string,
  entityId: number,
  nameLookup?: {
    villages?: Record<number, string>;
    users?: Record<number, string>;
  },
  explicitName?: string,
): string {
  const typeLabel = ENTITY_TYPE_LABELS[entityType] ?? '业务档案';
  if (explicitName) {
    return `${typeLabel} · ${explicitName} (#${entityId})`;
  }
  if ((entityType === 'village' || entityType === 'villages') && nameLookup?.villages?.[entityId]) {
    return `${typeLabel} · ${nameLookup.villages[entityId]} (#${entityId})`;
  }
  if ((entityType === 'user' || entityType === 'users') && nameLookup?.users?.[entityId]) {
    return `${typeLabel} · ${nameLookup.users[entityId]} (#${entityId})`;
  }
  return `${typeLabel} · 记录 #${entityId}`;
}

export const ROLE_TAG_TYPE: Record<Role, 'danger' | 'primary' | 'info'> = {
  system_admin: 'danger',
  village_admin: 'primary',
  tourist: 'info',
};

export const BUSINESS_SOURCE_LABELS: Record<string, string> = {
  demo: '演示样本',
  manual: '人工核采',
  monitor: '监测采集',
};

export function formatDateTimeShort(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatVersionBadge(version: string | undefined): string {
  if (!version) return '现行标准';
  if (version.includes('recommendation')) return '推荐规则 1.0';
  if (version.includes('raw')) return '生态指标标准 1.0';
  if (version.includes('tourism')) return '资源评分标准 1.0';
  if (version.includes('eco')) return '生态分项标准 1.0';
  return '现行标准';
}

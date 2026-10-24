// 阶段 7A：只评估资料，不修改输入、评分或业务状态。
export const QUALITY_TABLES = Object.freeze([
  'villages',
  'scenic_spots',
  'homestays',
  'foods',
  'activities',
  'environmental_data',
  'environmental_scores',
  'tourism_resource_scores',
  'tags',
  'village_tags',
]);
const dimensions = ['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'];
const resourceTables = ['scenic_spots', 'homestays', 'foods'];
const metadata = {
  villages: ['source', 'verified_at', 'review_status', 'coordinate_system'],
  scenic_spots: ['source_type', 'source', 'verified_at', 'review_status', 'cover'],
  homestays: ['source_type', 'source', 'verified_at', 'review_status', 'cover'],
  foods: ['source_type', 'source', 'verified_at', 'review_status', 'cover'],
  activities: ['source', 'verified_at', 'review_status'],
  environmental_data: ['verified_at', 'review_status'],
  environmental_scores: ['review_status'],
  tourism_resource_scores: ['review_status'],
};

export function assertAuditTarget(env) {
  if (
    env.NODE_ENV === 'production' ||
    env.DB_NAME !== 'rural_tourism' ||
    env.DB_HOST !== '127.0.0.1' ||
    String(env.DB_PORT || '3306') !== '3306' ||
    env.DB_ENABLED !== 'true'
  ) {
    throw new Error('质量审计仅允许非生产的本地 127.0.0.1:3306/rural_tourism');
  }
}

function numeric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value)) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}
const empty = (value) => typeof value !== 'string' || !value.trim();
const normalized = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z)?$/.test(value)
  )
    return false;
  return (
    calendarDate(value.slice(0, 10)) &&
    /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d/.test(value.slice(11)) &&
    Number.isFinite(new Date(value.replace(' ', 'T').replace(/Z?$/, 'Z')).getTime())
  );
}
function array(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function auditDataQuality(data, columns, inspectImage, now = new Date()) {
  const issues = [];
  const add = (table, row, field, code, severity, action) =>
    issues.push({
      table,
      id: row?.id ?? null,
      villageId: row?.village_id ?? (table === 'villages' ? row?.id : null),
      field,
      code,
      severity,
      action,
    });
  const villageIds = new Set((data.villages ?? []).map((row) => row.id));
  const sources = {};
  const uniqueImages = new Set();
  for (const table of QUALITY_TABLES) {
    const entries = data[table] ?? [];
    sources[table] = {};
    const duplicates = new Map();
    for (const row of entries) {
      if (table === 'tags' || table === 'village_tags') continue;
      const source = row.source_type ?? 'not-recorded';
      sources[table][source] = (sources[table][source] ?? 0) + 1;
      if (numeric(row.id) === null || !Number.isInteger(numeric(row.id)) || numeric(row.id) <= 0)
        add(table, row, 'id', 'INVALID_ID', 'error', '核对记录主键，不自动修改。');
      if (table !== 'villages' && !villageIds.has(row.village_id))
        add(table, row, 'village_id', 'MISSING_PARENT', 'error', '核对所属乡村及关联记录。');
      const fields =
        table === 'villages'
          ? ['name', 'address', 'introduction', 'season', 'opening_hours']
          : resourceTables.includes(table)
            ? ['name', 'description', 'unit']
            : table === 'activities'
              ? ['title', 'description', 'unit']
              : ['source', 'rule_version'];
      for (const field of fields) {
        if (table === 'environmental_data' && field === 'rule_version') continue;
        if (empty(row[field]))
          add(table, row, field, 'MISSING_TEXT', 'warning', '管理员补充资料或记录暂未提供的原因。');
      }
      if ('source_type' in row && !['demo', 'manual', 'monitor'].includes(row.source_type))
        add(
          table,
          row,
          'source_type',
          'INVALID_SOURCE',
          'error',
          '核对来源分类；人工录入不等于真实监测。',
        );
      if (source === 'manual' || source === 'monitor')
        add(
          table,
          row,
          'source_type',
          'PROVENANCE_REQUIRES_REVIEW',
          'review',
          '核实证据、授权、采集日期及审核记录，不能只依来源枚举判定真实。',
        );
      for (const field of ['created_at', 'updated_at']) {
        if (field in row && !timestamp(row[field]))
          add(
            table,
            row,
            field,
            'INVALID_TIMESTAMP',
            'error',
            '按 UTC 核对时间；不以更新时间代替核实日期。',
          );
      }
      if (table === 'villages' || resourceTables.includes(table) || table === 'activities') {
        if (!['active', 'disabled'].includes(row.status))
          add(
            table,
            row,
            'status',
            'INVALID_STATUS',
            'error',
            '核对业务启停状态；启用不代表资料审核通过。',
          );
        const moneyField = table === 'villages' ? 'average_cost' : 'price';
        const amount = numeric(row[moneyField]);
        if (amount === null || amount < 0 || amount > 9999999.99)
          add(
            table,
            row,
            moneyField,
            'INVALID_PRICE',
            'error',
            '核对非负参考价格及计价单位，不填造价格。',
          );
        const nameField = table === 'activities' ? 'title' : 'name';
        const key = `${row.village_id ?? ''}:${normalized(row[nameField])}${table === 'activities' ? `:${row.start_date}:${row.end_date}` : ''}`;
        if (!empty(row[nameField])) {
          const first = duplicates.get(key);
          if (first !== undefined)
            add(
              table,
              row,
              nameField,
              'POSSIBLE_DUPLICATE',
              'review',
              `与本表记录 #${first} 疑似重复；人工核对，禁止自动合并/删除。`,
            );
          else duplicates.set(key, row.id);
        }
      }
      if (table === 'villages') {
        const lng = numeric(row.longitude),
          lat = numeric(row.latitude);
        if (lng === null || lat === null || Math.abs(lng) > 180 || Math.abs(lat) > 90)
          add(
            table,
            row,
            'longitude,latitude',
            'INVALID_COORDINATES',
            'error',
            '核对合法坐标；不自动转换或推测位置。',
          );
        else if (lng === 0 && lat === 0)
          add(
            table,
            row,
            'longitude,latitude',
            'SUSPICIOUS_ORIGIN',
            'review',
            '核对 (0,0) 是否占位；合法范围不能证明地点正确。',
          );
        const gallery = array(row.gallery);
        if (!gallery || !gallery.length)
          add(table, row, 'gallery', 'MISSING_GALLERY', 'warning', '补充授权图集或明确无图状态。');
        const images = [
          ['cover', row.cover],
          ...(gallery ?? []).map((value, index) => [`gallery[${index}]`, value]),
        ];
        for (const [field, value] of images) {
          if (empty(value)) {
            add(table, row, field, 'MISSING_IMAGE', 'warning', '补充授权图片或占位说明。');
            continue;
          }
          uniqueImages.add(value);
          const result = inspectImage(value);
          if (result !== 'available')
            add(
              table,
              row,
              field,
              result === 'remote-unverified'
                ? 'REMOTE_IMAGE_UNVERIFIED'
                : result === 'invalid'
                  ? 'INVALID_IMAGE_PATH'
                  : 'LOCAL_IMAGE_UNAVAILABLE',
              result === 'remote-unverified' ? 'review' : 'error',
              result === 'remote-unverified'
                ? '远程图片未联网探测；后续核验可达性、图片内容与授权。'
                : '核对图片文件和路径；不读取工程外文件。',
            );
        }
      }
      if (table === 'activities') {
        if (
          !calendarDate(row.start_date) ||
          !calendarDate(row.end_date) ||
          row.end_date < row.start_date
        )
          add(
            table,
            row,
            'start_date,end_date',
            'INVALID_ACTIVITY_DATES',
            'error',
            '核对有效日期及开始/结束顺序。',
          );
        else if (row.end_date < now.toISOString().slice(0, 10))
          add(
            table,
            row,
            'end_date',
            'ACTIVITY_ENDED',
            'review',
            '活动已结束；核对展示说明，不自动停用或删除。',
          );
      }
      if (table.startsWith('environmental_') || table === 'tourism_resource_scores') {
        if (!calendarDate(row.record_date) || row.record_date > now.toISOString().slice(0, 10))
          add(
            table,
            row,
            'record_date',
            'INVALID_EVALUATION_DATE',
            'error',
            '核对真实有效且不在未来的观测/评价日期。',
          );
      }
      if (table === 'environmental_scores') {
        const missing = dimensions.filter(
          (key) => row[`${key}_score`] === null || row[`${key}_score`] === undefined,
        );
        const invalid = dimensions.filter(
          (key) =>
            !missing.includes(key) &&
            (numeric(row[`${key}_score`]) === null ||
              numeric(row[`${key}_score`]) < 0 ||
              numeric(row[`${key}_score`]) > 100),
        );
        if (missing.length)
          add(
            table,
            row,
            'scores',
            'MISSING_ENVIRONMENT_DIMENSIONS',
            'info',
            `缺少 ${missing.join('、')}；保留空值，不填零或编造指标。`,
          );
        const total = numeric(row.total_score);
        if (
          invalid.length ||
          (row.total_score !== null && (total === null || total < 0 || total > 100))
        )
          add(
            table,
            row,
            'scores,total_score',
            'INVALID_SCORE_RANGE',
            'error',
            '核对有限的 0～100 分值；0 是合法分数。',
          );
        if (
          (missing.length &&
            (row.status !== 'insufficient-data' ||
              row.total_score !== null ||
              row.level !== null)) ||
          (!missing.length && (row.status !== 'complete' || total === null || empty(row.level)))
        )
          add(
            table,
            row,
            'status,total_score,level',
            'INCONSISTENT_COMPLETENESS',
            'error',
            '核对完整性标识；本工具不重算或写回评分。',
          );
      }
    }
  }
  const schemaGaps = Object.entries(metadata).flatMap(([table, fields]) =>
    fields
      .filter((field) => !(columns[table] ?? []).includes(field))
      .map((field) => ({
        table,
        field,
        category: 'metadata-not-supported',
        action: '7B/7D 评估复用或增量迁移；7A 不加列、不假定历史记录已审核。',
      })),
  );
  return {
    generatedAt: now.toISOString(),
    standardVersion: 'data-quality-7a-v1',
    counts: Object.fromEntries(QUALITY_TABLES.map((table) => [table, (data[table] ?? []).length])),
    sources,
    uniqueImageReferences: uniqueImages.size,
    severityCounts: Object.fromEntries(
      ['error', 'warning', 'review', 'info'].map((severity) => [
        severity,
        issues.filter((i) => i.severity === severity).length,
      ]),
    ),
    schemaGaps,
    issues,
    boundaries: [
      '只读检查，不修复数据或计算评分。',
      '本地图片只检查文件存在且非空，不证明能够解码或已授权。',
      '远程图片不联网请求；坐标范围通过不证明地理位置或坐标系正确。',
      '未采集真实资料审核证据，不推定 manual/monitor 已核实。',
    ],
  };
}

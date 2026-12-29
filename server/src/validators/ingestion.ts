import { z } from 'zod';
import { villageFormSchema } from './admin.js';
import { provenanceSchema, type ProvenanceInput } from './provenance.js';
import type { VillageImportSeed } from '../services/villageImportPlan.js';
import {
  nationalKeyVillageSeeds,
  MCT_FIRST_BATCH_PUBLISHER,
  MCT_FIRST_BATCH_TITLE,
  MCT_FIRST_BATCH_URL,
  MCT_FIRST_BATCH_REF,
  MCT_FIRST_BATCH_PUBLISHED_ON,
} from '../data/nationalKeyVillages.js';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const ingestionItemSchema = z
  .object({
    identityKey: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(100),
    province: z.string().trim().min(2).max(40).optional(),
    name: z.string().trim().min(1).max(80),
    subtitle: z.string().trim().max(120).default(''),
    address: z.string().trim().min(2).max(200),
    introduction: z.string().trim().min(1).max(2000),
    sourcePublisher: z.string().trim().min(1).max(100).default(MCT_FIRST_BATCH_PUBLISHER),
    sourceTitle: z.string().trim().min(1).max(200).default(MCT_FIRST_BATCH_TITLE),
    sourceUrl: z.string().trim().max(500).default(MCT_FIRST_BATCH_URL),
    materialRef: z.string().trim().max(200).default(MCT_FIRST_BATCH_REF),
    publishedOn: z
      .string()
      .trim()
      .regex(datePattern)
      .nullable()
      .optional()
      .default(MCT_FIRST_BATCH_PUBLISHED_ON),
  })
  .strict();

export const ingestionRequestSchema = z
  .object({
    preset: z.enum(['national-31']).optional(),
    provinces: z.array(z.string().trim().min(2).max(40)).max(35).optional(),
    items: z.array(ingestionItemSchema).min(1).max(100).optional(),
  })
  .strict()
  .refine(
    (value) => Boolean(value.preset) !== Boolean(value.items),
    '请选择内置官方名录 preset 或上传自定义 items 清单（二选一）',
  );

export const geoEnrichRequestSchema = z
  .object({
    applyCoordinates: z.boolean().default(false),
    includeNearbyPois: z.boolean().default(true),
    radiusMeters: z.coerce.number().int().min(500).max(20000).default(5000),
  })
  .strict();

export type IngestionItemInput = z.infer<typeof ingestionItemSchema>;
export type IngestionRequest = z.infer<typeof ingestionRequestSchema>;
export type GeoEnrichRequest = z.infer<typeof geoEnrichRequestSchema>;

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function buildFieldEvidence(
  fieldPath: string,
  status: 'verified' | 'unverified',
  sourceIndexes: number[],
  collectedOn: string,
  note: string,
) {
  return {
    fieldPath,
    verificationStatus: status,
    verifiedOn: status === 'verified' ? collectedOn : null,
    sourceIndexes,
    reviewStatus: 'pending' as const,
    reviewedOn: null,
    updatedOn: collectedOn,
    note,
  };
}

export function normalizeIngestionItem(item: IngestionItemInput): VillageImportSeed {
  const collectedOn = todayUtc();
  const form = villageFormSchema.parse({
    name: item.name,
    subtitle: item.subtitle,
    address: item.address,
    introduction: item.introduction,
    cover: '',
    gallery: [],
    longitude: null,
    latitude: null,
    averageCost: null,
    season: '',
    openingHours: '',
    tagIds: [],
    status: 'disabled',
  });

  const provenance: ProvenanceInput = provenanceSchema.parse({
    identityKey: item.identityKey,
    kind: 'real',
    sources: [
      {
        publisher: item.sourcePublisher,
        title: item.sourceTitle,
        url: item.sourceUrl,
        materialRef: item.materialRef || `${item.sourceTitle}（${item.province ?? '公开名录'}）`,
        publishedOn: item.publishedOn ?? null,
        collectedOn,
      },
    ],
    verifiedOn: null,
    verificationNote:
      '通过管理端官方名录批量采集管道导入；已记录名称、行政归属与出处材料，经纬度、费用、图片及开放时间待地图补全或乡村管理员认领核实。',
    coordinateSystem: 'unknown',
    coordinateNote: '未核实，待地理编码 API 补全或人工核查。',
    imageType: 'unknown',
    imageCredit: '',
    imageLicense: '',
    priceNote: '费用未核实，保持空值，不代表免费。',
    fieldEvidence: [
      buildFieldEvidence('name', 'verified', [0], collectedOn, '来源公开名录记载的乡村名称。'),
      buildFieldEvidence(
        'address',
        'verified',
        [0],
        collectedOn,
        '来源公开名录记载的完整行政归属。',
      ),
      buildFieldEvidence(
        'subtitle',
        item.subtitle ? 'verified' : 'unverified',
        item.subtitle ? [0] : [],
        collectedOn,
        item.subtitle ? '来源资料概括的主题标签。' : '未提供副标题。',
      ),
      buildFieldEvidence(
        'introduction',
        'verified',
        [0],
        collectedOn,
        '基于公开名录与资料整理的简介。',
      ),
      buildFieldEvidence('coordinates', 'unverified', [], collectedOn, '待地理编码 API 补全。'),
      buildFieldEvidence('averageCost', 'unverified', [], collectedOn, '待乡村管理员核实。'),
      buildFieldEvidence('cover', 'unverified', [], collectedOn, '待上传已授权图片。'),
      buildFieldEvidence('gallery', 'unverified', [], collectedOn, '待上传已授权图集。'),
      buildFieldEvidence('season', 'unverified', [], collectedOn, '待核实适游季节。'),
      buildFieldEvidence('openingHours', 'unverified', [], collectedOn, '待乡村管理员核实。'),
      buildFieldEvidence('tourismScore', 'unverified', [], collectedOn, '待真实评价。'),
      buildFieldEvidence('transportScore', 'unverified', [], collectedOn, '待交通 POI 与评价。'),
      buildFieldEvidence('accommodationScore', 'unverified', [], collectedOn, '待民宿 POI 与评价。'),
    ],
  });

  return {
    identityKey: item.identityKey,
    form,
    provenance,
  };
}

export function resolveIngestionSeeds(request: IngestionRequest): VillageImportSeed[] {
  if (request.preset === 'national-31') {
    const selected = request.provinces?.length
      ? nationalKeyVillageSeeds.filter((seed) => request.provinces!.includes(seed.province))
      : nationalKeyVillageSeeds;
    return [...selected];
  }
  return (request.items ?? []).map(normalizeIngestionItem);
}

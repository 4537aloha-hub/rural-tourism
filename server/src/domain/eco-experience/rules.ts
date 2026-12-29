import type { EnvironmentKey } from '../../types/tourism.js';

export interface EcoExperienceRule {
  id: string;
  name: string;
  dimensions: readonly EnvironmentKey[];
  resourceTypes: readonly ('scenic-spots' | 'activities')[];
  keywords: readonly string[];
  excludedKeywords: readonly string[];
  requiresAccessSafetyEvidence: boolean;
  caution?: string;
}

// 分项分数达到既有“良好”分界且明显高于其余五项，才称为生态优势。
// 此阈值仅用于体验推荐，不参与综合分或既有等级计算。
export const ECO_STRENGTH_THRESHOLD = Object.freeze({
  minimumScore: 80,
  minimumLeadOverOtherDimensions: 8,
  maximumEvaluationAgeDays: 1095,
});

export const ECO_EXPERIENCE_RANK_WEIGHTS = Object.freeze({
  dimensionScore: 0.3,
  dimensionLead: 0.2,
  resourceTextMatch: 0.2,
  evaluationEvidence: 0.15,
  resourceEvidence: 0.15,
});

export const ECO_EXPERIENCE_RULES: readonly EcoExperienceRule[] = Object.freeze([
  {
    id: 'water-viewing',
    name: '滨水观景',
    dimensions: ['water'],
    resourceTypes: ['scenic-spots'],
    keywords: ['湖畔', '湖边', '滨水', '水岸', '河岸', '溪畔', '沿河', '湿地观景'],
    excludedKeywords: ['游泳', '漂流', '戏水', '水上项目', '饮用水'],
    requiresAccessSafetyEvidence: false,
    caution: '仅关联观景资源，不表示水体适合游泳、漂流、戏水或饮用。',
  },
  {
    id: 'forest-walking',
    name: '山林慢游',
    dimensions: ['ecology', 'air'],
    resourceTypes: ['scenic-spots'],
    keywords: ['森林步道', '山林步道', '林间步道', '林下漫步', '山林慢游', '林间漫步', '森林漫步'],
    excludedKeywords: ['登山', '攀岩', '越野', '探险', '徒步挑战', '高强度', '漂流'],
    requiresAccessSafetyEvidence: false,
    caution: '仅关联已登记的慢行资源，不表示高强度徒步适宜性或对所有游客的适用性。',
  },
  {
    id: 'nature-photography',
    name: '自然观察与摄影',
    dimensions: ['ecology', 'water', 'air'],
    resourceTypes: ['scenic-spots'],
    keywords: ['自然观察', '生态观察', '观景台', '山水观景', '湿地观景', '摄影点', '观鸟台'],
    excludedKeywords: ['游泳', '漂流', '攀岩', '登山挑战'],
    requiresAccessSafetyEvidence: false,
  },
  {
    id: 'eco-education',
    name: '生态科普',
    dimensions: ['soil', 'ecology', 'water', 'agriculture'],
    resourceTypes: ['scenic-spots'],
    keywords: ['生态科普', '自然科普', '生态研学', '水生态科普', '土壤科普', '农耕科普'],
    excludedKeywords: ['食用认证', '食品安全认证'],
    requiresAccessSafetyEvidence: false,
    caution: '生态评价不构成农产品或食品安全认证。',
  },
  {
    id: 'countryside-walking',
    name: '村落漫步',
    dimensions: ['air', 'garbage'],
    resourceTypes: ['scenic-spots'],
    keywords: ['村落漫步', '古村漫步', '村内步道', '村道慢行', '古村游览'],
    excludedKeywords: ['登山挑战', '越野', '攀岩'],
    requiresAccessSafetyEvidence: false,
  },
  {
    id: 'farming-experience',
    name: '农事体验',
    dimensions: ['agriculture', 'soil'],
    resourceTypes: ['scenic-spots', 'activities'],
    keywords: ['农事体验', '采摘', '农耕体验', '农事研学', '生态农场'],
    excludedKeywords: ['食品安全认证', '已获认证'],
    // 现有资源表没有开放许可及适用人群字段；没有经核验的准入安全资料时一律不推荐。
    requiresAccessSafetyEvidence: true,
    caution: '生态评价不构成农产品或食品安全认证。',
  },
]);

export const ECO_DIMENSION_LABELS: Readonly<Record<EnvironmentKey, string>> = Object.freeze({
  air: '空气环境',
  water: '水环境',
  soil: '土壤环境',
  ecology: '生态资源',
  garbage: '垃圾治理',
  agriculture: '农业生态',
});

export const ECO_RESOURCE_SCAN_LIMIT = 500;
export const ECO_RECOMMENDATION_LIMIT = 50;

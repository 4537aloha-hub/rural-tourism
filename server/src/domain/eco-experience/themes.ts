/**
 * 主题仅把阶段12A已经命中的体验类型分组；不会单独从生态分数推导景点或准入条件。
 * “山林慢游”沿用低强度慢行表述，避免暗示高强度徒步适宜性。
 */
export interface EcoTourThemeRule {
  id: string;
  name: string;
  experienceTypeIds: readonly string[];
}

export const ECO_TOUR_THEMES: readonly EcoTourThemeRule[] = Object.freeze([
  { id: 'water-slow', name: '滨水慢游', experienceTypeIds: ['water-viewing'] },
  { id: 'forest-walk', name: '山林慢游', experienceTypeIds: ['forest-walking'] },
  { id: 'nature-photo', name: '自然摄影', experienceTypeIds: ['nature-photography'] },
  { id: 'eco-study', name: '生态研学', experienceTypeIds: ['eco-education'] },
  { id: 'countryside-walk', name: '村落漫步', experienceTypeIds: ['countryside-walking'] },
  { id: 'rural-farming', name: '乡村农事体验', experienceTypeIds: ['farming-experience'] },
]);

export const ECO_THEME_ROUTE_LIMITATION =
  '旅游资源未记录独立坐标，系统也未接入路线服务；以下仅按匹配顺序列出站点，不提供地图路线、距离或耗时。';

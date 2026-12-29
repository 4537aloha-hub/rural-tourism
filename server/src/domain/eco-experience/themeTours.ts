import { ECO_THEME_ROUTE_LIMITATION, ECO_TOUR_THEMES } from './themes.js';
import { ECO_RECOMMENDATION_LIMIT } from './rules.js';
import type { EcoExperienceResponse } from './types.js';

export type EcoThemeStation = EcoExperienceResponse['recommendations'][number] & {
  stationOrder: number;
  coordinates: null;
  imageUrl: null;
  locationStatus: 'resource-coordinates-not-recorded';
};

export interface EcoThemeTourResponse extends EcoExperienceResponse {
  themes: Array<{
    id: string;
    name: string;
    stations: EcoThemeStation[];
  }>;
  route: {
    available: false;
    mode: 'ordered-stops-only';
    limitation: string;
  };
  limitations: string[];
}

/** 将可信的12A命中结果分组为主题，不重新计算生态分或资源匹配。 */
export function buildEcoThemeTours(experience: EcoExperienceResponse): EcoThemeTourResponse {
  const evaluationAllowsThemes =
    experience.evaluationStatus === 'ready' ||
    (experience.evaluationStatus === 'demo' && experience.isDemo);
  const usableRecommendations = evaluationAllowsThemes ? experience.recommendations : [];
  const themes = ECO_TOUR_THEMES.flatMap((rule) => {
    const accepted = new Set(rule.experienceTypeIds);
    const seen = new Set<string>();
    const stations: EcoThemeStation[] = [];
    for (const recommendation of usableRecommendations) {
      if (
        !accepted.has(recommendation.experienceType.id) ||
        recommendation.availability !== 'active' ||
        (recommendation.evidenceStatus !== 'verified' && recommendation.evidenceStatus !== 'demo')
      )
        continue;
      const key = `${recommendation.resourceType}:${recommendation.resourceId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stations.push({
        ...recommendation,
        stationOrder: stations.length + 1,
        // 现有旅游资源表没有资源级坐标或图片字段，不能借用乡村坐标制造地图点。
        coordinates: null,
        imageUrl: null,
        locationStatus: 'resource-coordinates-not-recorded',
      });
    }
    return stations.length ? [{ id: rule.id, name: rule.name, stations }] : [];
  });

  const limitations = [ECO_THEME_ROUTE_LIMITATION];
  if (experience.resourceEvidenceSummary.truncated)
    limitations.push('资源扫描达到首版读取上限，当前主题结果可能未覆盖该乡村全部资源。');
  if (experience.recommendations.length >= ECO_RECOMMENDATION_LIMIT)
    limitations.push('主题站点受首版展示数量上限约束，当前结果不代表全部匹配资源。');
  if (experience.isDemo)
    limitations.push(
      '生态评价或匹配资源含演示数据，仅供演示，不代表真实监测、实际开放或活动举办。',
    );
  if (experience.evaluationStatus !== 'ready' && experience.evaluationStatus !== 'demo')
    limitations.push('当前生态评价不足以识别可用优势，未生成主题游览站点。');
  else if (!themes.length)
    limitations.push('当前没有与可确认生态优势匹配且符合12A来源与状态规则的旅游资源。');

  return {
    ...experience,
    themes,
    route: {
      available: false,
      mode: 'ordered-stops-only',
      limitation: ECO_THEME_ROUTE_LIMITATION,
    },
    limitations,
  };
}

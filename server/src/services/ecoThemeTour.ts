import { ECO_RECOMMENDATION_LIMIT } from '../domain/eco-experience/rules.js';
import { buildEcoThemeTours } from '../domain/eco-experience/themeTours.js';
import type { EcoExperienceRecommendationService } from './ecoExperienceRecommendation.js';

export class EcoThemeTourService {
  constructor(private experiences: Pick<EcoExperienceRecommendationService, 'get'>) {}

  async get(villageId: number) {
    // 使用12A原服务的完整确定性匹配结果，再做主题分组；不另行推断资源或评分。
    const result = await this.experiences.get(villageId, ECO_RECOMMENDATION_LIMIT);
    return buildEcoThemeTours(result);
  }
}

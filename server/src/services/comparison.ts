import { calculateRecommendations } from '../algorithms/recommendation.js';
import { transaction } from '../config/database.js';
import { RecommendationRepository } from '../repositories/recommendation.js';
import type { TourismRepository } from '../repositories/tourism.js';
import { comparisonSchema, type ComparisonInput } from '../validators/comparison.js';

export class ComparisonService {
  constructor(private tourism: TourismRepository) {}
  compare(value: ComparisonInput) {
    const input = comparisonSchema.parse(value);
    return transaction(
      this.tourism.pool,
      async (db) => {
        const candidates = await new RecommendationRepository(this.tourism.pool).candidates(
          db,
          input.villageIds,
        );
        const tags = await this.tourism.tags(db);
        // 原算法只按偏好及各村资料评分，候选数量不影响权重或单村得分。
        const computed = calculateRecommendations(candidates, tags, {
          preferences: input.preferences,
          sort: 'recommended',
          limit: 3,
        });
        const items = [];
        for (const id of input.villageIds) {
          const candidate = candidates.find((entry) => entry.id === id);
          if (!candidate) {
            items.push({
              id,
              available: false,
              village: null,
              recommendation: null,
              resourceScorePending: false,
              updatedAt: null,
              notice: '乡村不存在或已停用，请移除后重新选择。',
            });
            continue;
          }
          const village = await this.tourism.village(id, db);
          const recommendation = computed.items.find((entry) => entry.villageId === id) ?? null;
          items.push({
            id,
            available: true,
            village,
            recommendation,
            resourceScorePending: candidate.resourceScorePending ?? false,
            updatedAt: candidate.updatedAt,
            notice: recommendation
              ? ''
              : '本次共同偏好下未入选；可能存在资料不足或预算、距离等筛选条件，不补造推荐分。',
          });
        }
        // 保留选择顺序，不用缺失分数生成对比排名，不调用save/audit等写入方法。
        return {
          items,
          preferences: input.preferences,
          effectiveWeights: computed.meta.effectiveWeights,
          ruleVersion: computed.meta.ruleVersion,
          generatedAt: new Date().toISOString(),
        };
      },
      { readOnly: true },
    );
  }
}

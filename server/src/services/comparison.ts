import { calculateRecommendations } from '../algorithms/recommendation.js';
import { transaction } from '../config/database.js';
import { RecommendationRepository } from '../repositories/recommendation.js';
import { EcoExperienceRepository } from '../repositories/ecoExperience.js';
import { ECO_RECOMMENDATION_LIMIT } from '../domain/eco-experience/rules.js';
import {
  buildEcoExperienceComparison,
  type EcoComparisonEntry,
} from '../domain/eco-experience/comparison.js';
import { recommendEcoExperiences } from '../domain/eco-experience/recommend.js';
import type { TourismRepository } from '../repositories/tourism.js';
import { comparisonSchema, type ComparisonInput } from '../validators/comparison.js';

type EcoExperienceInputReader = Pick<EcoExperienceRepository, 'load'>;

export class ComparisonService {
  constructor(
    private tourism: TourismRepository,
    private ecoInputs: EcoExperienceInputReader = new EcoExperienceRepository(
      tourism.pool,
      tourism.includeDemoData,
    ),
    private now: () => Date = () => new Date(),
  ) {}
  compare(value: ComparisonInput) {
    const input = comparisonSchema.parse(value);
    return transaction(
      this.tourism.pool,
      async (db) => {
        const generatedAt = this.now();
        const candidates = await new RecommendationRepository(
          this.tourism.pool,
          this.tourism.includeDemoData,
        ).candidates(db, input.villageIds);
        const tags = await this.tourism.tags(db);
        // 原算法只按偏好及各村资料评分，候选数量不影响权重或单村得分。
        const computed = calculateRecommendations(candidates, tags, {
          preferences: input.preferences,
          sort: 'recommended',
          limit: 3,
        });
        const items = [];
        const ecoEntries: EcoComparisonEntry[] = [];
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
            ecoEntries.push({ villageId: id, villageName: `乡村${id}`, available: false });
            continue;
          }
          const village = await this.tourism.village(id, db);
          const ecoInput = await this.ecoInputs.load(id, db);
          const ecoExperience = recommendEcoExperiences(ecoInput, {
            now: generatedAt,
            limit: ECO_RECOMMENDATION_LIMIT,
          });
          ecoEntries.push({
            villageId: id,
            villageName: village.name,
            available: true,
            input: ecoInput,
            experience: ecoExperience,
          });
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
          generatedAt: generatedAt.toISOString(),
          ecoExperienceComparison: buildEcoExperienceComparison(
            ecoEntries,
            input.preferences.tagIds
              .map((id) => tags.find((tag) => tag.id === id)?.name)
              .filter((name): name is string => !!name),
          ),
        };
      },
      { readOnly: true },
    );
  }
}

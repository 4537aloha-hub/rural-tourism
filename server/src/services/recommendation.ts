import { calculateRecommendations } from '../algorithms/recommendation.js';
import { transaction } from '../config/database.js';
import { RecommendationRepository } from '../repositories/recommendation.js';
import type { TourismRepository } from '../repositories/tourism.js';
import type { RecommendationInput, RecommendationResponse } from '../types/tourism.js';

export class RecommendationService {
  private records: RecommendationRepository;
  constructor(private tourism: TourismRepository) {
    this.records = new RecommendationRepository(tourism.pool);
  }
  generate(input: RecommendationInput, userId?: number) {
    return transaction(this.tourism.pool, async (db) => {
      // 同一事务快照读取候选、标签、详情，防止后台更新造成分数与卡片不一致。
      const candidates = await this.records.candidates(db);
      const tags = await this.tourism.tags(db);
      const computed = calculateRecommendations(candidates, tags, input);
      const response: RecommendationResponse = { ...computed, villages: [] };
      for (const item of response.items)
        response.villages.push(await this.tourism.village(item.villageId, db));
      if (userId !== undefined) await this.records.save(db, userId, input, response);
      return response;
    });
  }
  history(userId: number, query: { page: number; pageSize: number }) {
    return transaction(this.tourism.pool, (db) => this.records.history(userId, query, db));
  }
}

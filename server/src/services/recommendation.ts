import { calculateRecommendations } from '../algorithms/recommendation.js';
import { transaction } from '../config/database.js';
import { RecommendationRepository } from '../repositories/recommendation.js';
import type { TourismRepository } from '../repositories/tourism.js';
import type { RecommendationInput, RecommendationResponse } from '../types/tourism.js';
import type { Village } from '../types/tourism.js';
import { recommendEcoExperiences } from '../domain/eco-experience/recommend.js';
import { rerankByEcoExperiencePreference } from '../domain/eco-experience/preferenceReranker.js';
import type { EcoExperienceInput, EcoExperienceResponse } from '../domain/eco-experience/types.js';
import { gateDemoEcoExperience } from '../domain/eco-experience/demoGate.js';

function ecoInput(village: Village): EcoExperienceInput {
  const environment = village.environment;
  const resources: EcoExperienceInput['resources'] = [];
  for (const resource of village.scenicSpots) {
    if (!Number.isInteger(resource.id) || !resource.id) continue;
    resources.push({
      id: resource.id,
      resourceType: 'scenic-spots',
      name: resource.name,
      description: resource.description,
      status: 'active',
      provenance: resource.provenance ?? null,
      provenancePresent: resource.provenance !== undefined && resource.provenance !== null,
    });
  }
  return {
    village: {
      id: village.id,
      name: village.name,
      address: village.address,
      sourceType: village.sourceType ?? environment.sourceType,
      provenance: village.provenance ?? null,
    },
    evaluation: {
      id: environment.id ?? null,
      scores: environment.scores,
      totalScore: environment.totalScore,
      status: environment.status,
      missingItems: environment.missingItems,
      sourceType: environment.sourceType,
      source: environment.source,
      recordDate: environment.recordDate,
      updatedAt: environment.updatedAt,
      ruleVersion: environment.ruleVersion,
      inputMode: environment.inputMode ?? 'legacy',
      metricEvidence: environment.metricEvidence,
    },
    resources,
    resourcesTruncated: false,
  };
}

export class RecommendationService {
  private records: RecommendationRepository;
  constructor(
    private tourism: TourismRepository,
    private ecoExperienceDemoEnabled = false,
  ) {
    this.records = new RecommendationRepository(tourism.pool, tourism.includeDemoData);
  }
  generate(input: RecommendationInput, userId?: number) {
    return transaction(this.tourism.pool, async (db) => {
      // 同一事务快照读取候选、标签、详情，防止后台更新造成分数与卡片不一致。
      const candidates = await this.records.candidates(db);
      const tags = await this.tourism.tags(db);
      const computed = calculateRecommendations(candidates, tags, input);
      const response: RecommendationResponse = { ...computed, villages: [] };
      const villages = new Map<number, Village>();
      const ecoSignals = new Map<number, EcoExperienceResponse>();
      const evaluatedAt = new Date();
      for (const item of response.items) {
        const village = await this.tourism.village(item.villageId, db);
        villages.set(village.id, village);
        ecoSignals.set(
          village.id,
          gateDemoEcoExperience(
            recommendEcoExperiences(ecoInput(village), { now: evaluatedAt, limit: 20 }),
            this.ecoExperienceDemoEnabled,
          ),
        );
      }
      const reranked = rerankByEcoExperiencePreference(response.items, tags, ecoSignals, input);
      response.items = reranked.items;
      response.meta.ecoPreferenceRerank = reranked.meta;
      response.villages = reranked.items.flatMap((item) => {
        const village = villages.get(item.villageId);
        return village ? [village] : [];
      });
      if (userId !== undefined) await this.records.save(db, userId, input, response);
      return response;
    });
  }
  history(userId: number, query: { page: number; pageSize: number }) {
    return transaction(this.tourism.pool, (db) => this.records.history(userId, query, db));
  }
  softDeleteOne(userId: number, id: number) {
    return this.records.softDeleteOne(userId, id);
  }
  softDeleteBatch(userId: number, ids?: number[]) {
    return this.records.softDeleteBatch(userId, ids);
  }
}

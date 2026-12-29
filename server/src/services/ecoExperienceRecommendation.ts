import { transaction } from '../config/database.js';
import { EcoExperienceRepository } from '../repositories/ecoExperience.js';
import { recommendEcoExperiences } from '../domain/eco-experience/recommend.js';
import type { Pool } from 'mysql2/promise';
import { gateDemoEcoExperience } from '../domain/eco-experience/demoGate.js';

export class EcoExperienceRecommendationService {
  private repository: EcoExperienceRepository;

  constructor(
    private pool: Pool,
    private options: { demoEnabled?: boolean; includeDemoData?: boolean } = {},
    private now: () => Date = () => new Date(),
  ) {
    this.repository = new EcoExperienceRepository(pool, options.includeDemoData ?? true);
  }

  get(villageId: number, limit = 20) {
    return transaction(
      this.pool,
      async (db) =>
        gateDemoEcoExperience(recommendEcoExperiences(await this.repository.load(villageId, db), {
          now: this.now(),
          limit,
        }), this.options.demoEnabled === true),
      { readOnly: true },
    );
  }
}

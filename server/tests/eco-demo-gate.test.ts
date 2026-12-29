import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { gateDemoEcoExperience } from '../src/domain/eco-experience/demoGate.js';
import { parseEnv } from '../src/config/env.js';
import type { EcoExperienceResponse } from '../src/domain/eco-experience/types.js';
import {
  ECO_EXPERIENCE_DEMO_TARGETS,
  demoEvaluationSource,
  demoResourceVerificationNote,
  planEcoExperienceDemo,
  simulateEcoExperienceDemo,
} from '../src/scripts/seed-eco-experience-demo.js';

const result: EcoExperienceResponse = {
  villageId: 8,
  evaluationStatus: 'demo',
  isDemo: true,
  evaluation: {
    id: 1,
    recordDate: '2026-10-01',
    updatedAt: '2026-10-01T00:00:00.000Z',
    sourceType: 'demo',
    source: 'fixture',
    ruleVersion: 'eco-demo-v1',
    evidenceStatus: 'demo',
  },
  strengths: [
    { dimension: 'water', label: '水环境', score: 98, leadOverOtherDimensions: 16 },
  ],
  recommendations: [],
  resourceEvidenceSummary: {
    active: 0,
    unavailable: 0,
    verified: 0,
    demo: 0,
    unverified: 0,
    missingSource: 0,
    needsReverification: 0,
    truncated: false,
  },
  generatedAt: '2026-10-01T00:00:00.000Z',
};

test('demo gate hides demo strengths unless explicitly enabled and leaves real results intact', () => {
  const hidden = gateDemoEcoExperience(result, false);
  assert.equal(hidden.demoModeEnabled, false);
  assert.deepEqual(hidden.strengths, []);
  assert.deepEqual(hidden.recommendations, []);
  const enabled = gateDemoEcoExperience(result, true);
  assert.equal(enabled.demoModeEnabled, true);
  assert.equal(enabled.strengths.length, 1);
  const real = gateDemoEcoExperience({ ...result, isDemo: false }, false);
  assert.equal(real.strengths.length, 1);
  assert.equal(real.demoModeEnabled, false);
});

test('eco demo mode is off by default and cannot be enabled outside localhost development', () => {
  assert.equal(parseEnv({}).ecoExperienceDemoEnabled, false);
  assert.equal(parseEnv({ ECO_EXPERIENCE_DEMO_ENABLED: 'true' }).ecoExperienceDemoEnabled, true);
  assert.throws(() =>
    parseEnv({ NODE_ENV: 'production', ECO_EXPERIENCE_DEMO_ENABLED: 'true' }),
  );
  assert.throws(() =>
    parseEnv({ HOST: '0.0.0.0', ECO_EXPERIENCE_DEMO_ENABLED: 'true' }),
  );
});

test('fixed demo scenarios exercise multiple real matcher rules and theme grouping without coordinates', () => {
  assert.equal(ECO_EXPERIENCE_DEMO_TARGETS.length, 2);
  for (const target of ECO_EXPERIENCE_DEMO_TARGETS) {
    const output = simulateEcoExperienceDemo(target);
    assert.ok(output.strengths.length >= 1);
    assert.equal(output.recommendations.length, 3);
    assert.ok(new Set(output.recommendations.map((item) => item.experienceType.id)).size >= 2);
    assert.ok(output.recommendations.every((item) => item.evidenceStatus === 'demo'));
    assert.ok(output.recommendations.every((item) => item.reason.includes('演示')));
    assert.ok(output.themes.length >= 2);
    assert.equal(output.routeAvailable, false);
  }
});

test('a second dry-run recognizes only fixed seed markers and plans no duplicate inserts', async () => {
  const fakePool = {
    execute: async (sql: string, values: unknown[]) => {
      const targetId = Number(values[0]);
      const target = ECO_EXPERIENCE_DEMO_TARGETS.find((item) => item.villageId === targetId)!;
      const score = {
        id: target.villageId + 100,
        source: demoEvaluationSource(target),
        air_score: target.scores.air,
        water_score: target.scores.water,
        soil_score: target.scores.soil,
        ecology_score: target.scores.ecology,
        garbage_score: target.scores.garbage,
        agriculture_score: target.scores.agriculture,
        total_score: target.scenario === 'water' ? 85.2 : 84.4,
        record_date: '2026-11-01',
      };
      let result: unknown[];
      if (sql.includes('FROM villages WHERE id=?')) {
        result = [{
          id: target.villageId,
          name: target.villageName,
          address: '演示地址',
          status: 'active',
          source_type: 'demo',
          data_provenance: null,
        }];
      } else if (sql.includes('FROM environmental_scores')) {
        result = [score];
      } else if (sql.includes('FROM scenic_spots')) {
        result = target.resources.map((resource, index) => ({
          id: target.villageId * 100 + index,
          name: resource.name,
          description: resource.description,
          price: 0,
          unit: '演示未报价',
          status: 'active',
          data_provenance: JSON.stringify({
            kind: 'demo',
            verificationNote: demoResourceVerificationNote(target, resource),
          }),
        }));
      } else {
        throw new Error(`unexpected SQL: ${sql}`);
      }
      return [result, []];
    },
  } as unknown as Pool;

  const plan = await planEcoExperienceDemo(fakePool);
  assert.equal(plan.length, 2);
  for (const targetPlan of plan) {
    assert.equal(targetPlan.appendedEvaluation.action, 'already-present');
    assert.ok(targetPlan.resources.every((resource) => resource.action === 'already-present'));
    assert.equal(targetPlan.simulatedPipeline.recommendations.length, 3);
  }
});

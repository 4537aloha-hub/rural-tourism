import type { ResultSetHeader, Pool, RowDataPacket } from 'mysql2/promise';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { calculateEnvironmentScores } from '../algorithms/environmentScore.js';
import { parseEnv } from '../config/env.js';
import { createDatabase, rows, type Executor } from '../config/database.js';
import { buildEcoThemeTours } from '../domain/eco-experience/themeTours.js';
import { recommendEcoExperiences } from '../domain/eco-experience/recommend.js';
import type { EcoExperienceInput } from '../domain/eco-experience/types.js';
import type { EnvironmentKey } from '../types/tourism.js';
import { contentHash } from '../services/provenance.js';

export const ECO_EXPERIENCE_DEMO_SEED_ID = 'local-eco-experience-demo-v1';
const sourcePrefix = `演示场景数据（${ECO_EXPERIENCE_DEMO_SEED_ID}`;
const priceNote =
  '演示资源没有真实报价；旧表要求填写数值，0 仅为结构占位，不表示免费或实际价格。';

export const ECO_EXPERIENCE_DEMO_TARGETS = [
  {
    villageId: 8,
    villageName: '湖隐村',
    scenario: 'water',
    scores: { air: 82, water: 98, soil: 82, ecology: 82, garbage: 82, agriculture: 82 },
    resources: [
      {
        key: 'lake-walk',
        name: '湖畔慢行步道（演示）',
        description: '演示匹配资源：湖畔观景与慢行；不代表真实存在、开放或有通行许可。',
      },
      {
        key: 'lake-photo',
        name: '湖景摄影点（演示）',
        description: '演示匹配资源：湖景观察与摄影；不提供水上活动、开放或安全结论。',
      },
      {
        key: 'water-education',
        name: '水生态科普点（演示）',
        description: '演示匹配资源：水生态主题科普；不代表真实场地、课程或实际举办。',
      },
    ],
  },
  {
    villageId: 6,
    villageName: '松野村',
    scenario: 'forest',
    scores: { air: 82, water: 82, soil: 82, ecology: 98, garbage: 82, agriculture: 82 },
    resources: [
      {
        key: 'forest-walk',
        name: '林间漫步步道（演示）',
        description: '演示匹配资源：林间慢行；未提供活动强度、开放或许可信息。',
      },
      {
        key: 'nature-photo',
        name: '自然观察摄影点（演示）',
        description: '演示匹配资源：自然观察与摄影；不代表真实点位、野生动物或开放情况。',
      },
      {
        key: 'eco-education',
        name: '生态研学科普点（演示）',
        description: '演示匹配资源：生态研学与自然科普；不代表真实场地、课程或许可。',
      },
    ],
  },
] as const;

export type EcoExperienceDemoTarget = (typeof ECO_EXPERIENCE_DEMO_TARGETS)[number];
type Target = EcoExperienceDemoTarget;
type DemoResource = Target['resources'][number];
type VillageRow = RowDataPacket & {
  id: number;
  name: string;
  address: string;
  status: string;
  source_type: string;
  data_provenance: unknown;
};
type ExistingScore = RowDataPacket & {
  id: number;
  source: string;
  air_score: number | null;
  water_score: number | null;
  soil_score: number | null;
  ecology_score: number | null;
  garbage_score: number | null;
  agriculture_score: number | null;
  total_score: number | null;
  record_date: string;
};
type ExistingResource = RowDataPacket & {
  id: number;
  name: string;
  description: string;
  price: number;
  unit: string;
  status: 'active' | 'disabled';
  data_provenance: unknown;
};

const parseJson = (value: unknown): Record<string, unknown> | null => {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

function resourceMarker(target: Target, resource: DemoResource) {
  return `${ECO_EXPERIENCE_DEMO_SEED_ID}:${target.scenario}:${resource.key}`;
}

export function demoEvaluationSource(target: Target) {
  return `${sourcePrefix}:${target.scenario}）；仅用于体验规则联调，不代表真实监测结果。`;
}

export function demoResourceVerificationNote(target: Target, resource: DemoResource) {
  return `演示资源标识：${resourceMarker(target, resource)}；合成联调资料，不代表真实存在、开放、获批或安全。`;
}

function provenance(target: Target, resource: DemoResource) {
  return {
    kind: 'demo',
    sources: [],
    verifiedOn: null,
    verificationNote: demoResourceVerificationNote(target, resource),
    coordinateSystem: 'unknown',
    coordinateNote: '未录入资源坐标，不用于地图点位、路线、距离或耗时。',
    imageType: 'placeholder',
    imageCredit: '',
    imageLicense: '',
    priceNote,
  };
}

async function targetVillage(pool: Executor, target: Target, lock = false) {
  const result = await rows<VillageRow>(
    pool,
    `SELECT id,name,address,status,source_type,data_provenance FROM villages WHERE id=?${lock ? ' FOR UPDATE' : ''}`,
    [target.villageId],
  );
  const village = result[0];
  const metadata = village ? parseJson(village.data_provenance) : null;
  if (
    !village ||
    village.name !== target.villageName ||
    village.status !== 'active' ||
    village.source_type !== 'demo' ||
    metadata?.kind === 'real'
  )
    throw new Error(
      `目标乡村身份不符合固定演示名单（id=${target.villageId}, name=${target.villageName}），停止操作。`,
    );
  return village;
}

async function existingScores(pool: Executor, target: Target, lock = false) {
  return rows<ExistingScore>(
    pool,
    `SELECT id,source,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score,total_score,record_date FROM environmental_scores WHERE village_id=? AND source_type='demo' AND source LIKE ? ORDER BY id${lock ? ' FOR UPDATE' : ''}`,
    [target.villageId, `${sourcePrefix}:${target.scenario}）%`],
  );
}

async function latestDemoEvaluation(pool: Executor, target: Target) {
  const matches = await rows<ExistingScore>(
    pool,
    `SELECT id,source,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score,total_score,record_date FROM environmental_scores WHERE village_id=? AND source_type='demo' ORDER BY record_date DESC,id DESC LIMIT 1`,
    [target.villageId],
  );
  return matches[0] ?? null;
}

async function existingResources(pool: Executor, target: Target, lock = false) {
  return rows<ExistingResource>(
    pool,
    `SELECT id,name,description,price,unit,status,data_provenance FROM scenic_spots WHERE village_id=?${lock ? ' FOR UPDATE' : ''}`,
    [target.villageId],
  );
}

function assertNoNameCollision(
  target: Target,
  existing: ExistingResource[],
  planned: DemoResource,
) {
  const sameName = existing.filter((resource) => resource.name === planned.name);
  if (!sameName.length) return;
  if (sameName.length === 1) {
    const resource = sameName[0]!;
    const markerMatches =
      parseJson(resource.data_provenance)?.verificationNote ===
      demoResourceVerificationNote(target, planned);
    if (
      markerMatches &&
      resource.description === planned.description &&
      Number(resource.price) === 0 &&
      resource.unit === '演示未报价' &&
      resource.status === 'active'
    )
      return;
    if (markerMatches)
      throw new Error(`已存在的演示景点与本脚本预期内容不一致，拒绝更新：${target.villageName}/${planned.name}`);
  }
  throw new Error(
    `景点名称发生非本脚本数据冲突，拒绝覆盖或重复创建：${target.villageName}/${planned.name}`,
  );
}

function evaluationCalculation(target: Target) {
  const scores = target.scores as Record<EnvironmentKey, number | null>;
  return calculateEnvironmentScores(scores);
}

function plannedMatch(
  target: Target,
  village: VillageRow,
  existing: ExistingResource[],
  resourcesToInsert: readonly DemoResource[] = target.resources,
) {
  const calculation = evaluationCalculation(target);
  const now = new Date();
  const proposedResources = resourcesToInsert.map((resource, index) => ({
    id: target.villageId * 1000 + index + 1,
    resourceType: 'scenic-spots' as const,
    name: resource.name,
    description: resource.description,
    status: 'active' as const,
    provenance: null,
    provenancePresent: false,
  }));
  const input: EcoExperienceInput = {
    village: {
      id: target.villageId,
      name: village.name,
      address: village.address,
      sourceType: 'demo',
      provenance: null,
    },
    evaluation: {
      id: 999999,
      scores: calculation.scores,
      totalScore: calculation.totalScore,
      status: 'complete',
      missingItems: [],
      sourceType: 'demo',
      source: demoEvaluationSource(target),
      recordDate: now.toISOString().slice(0, 10),
      updatedAt: now.toISOString(),
      ruleVersion: 'eco-demo-v1',
      inputMode: 'scores',
    },
    resources: [
      ...existing.map((resource) => ({
        id: Number(resource.id),
        resourceType: 'scenic-spots' as const,
        name: String(resource.name),
        description: String(resource.description ?? ''),
        status: resource.status,
        provenance: null,
        provenancePresent: false,
      })),
      ...proposedResources,
    ],
    resourcesTruncated: false,
  };
  const recommendation = recommendEcoExperiences(input, { now, limit: 20 });
  const themes = buildEcoThemeTours(recommendation);
  return {
    strengths: recommendation.strengths.map(({ dimension, label, score, leadOverOtherDimensions }) => ({
      dimension,
      label,
      score,
      leadOverOtherDimensions,
    })),
    recommendations: recommendation.recommendations.map((item) => ({
      experienceType: item.experienceType,
      resourceName: item.resourceName,
      relatedDimensions: item.relatedDimensions.map((dimension) => dimension.label),
      evidenceStatus: item.evidenceStatus,
      reason: item.recommendationReason,
    })),
    themes: themes.themes.map((theme) => ({ name: theme.name, stations: theme.stations.length })),
    routeAvailable: themes.route.available,
  };
}

// Planned auto-increment IDs are only needed to run the same pure matcher during dry-run.
export function simulateEcoExperienceDemo(target: Target) {
  const village = {
    id: target.villageId,
    name: target.villageName,
    address: '本地演示数据',
    status: 'active',
    source_type: 'demo',
    data_provenance: null,
  } as VillageRow;
  return plannedMatch(target, village, []);
}

export async function planEcoExperienceDemo(pool: Pool) {
  const output = [];
  for (const target of ECO_EXPERIENCE_DEMO_TARGETS) {
    const village = await targetVillage(pool, target);
    const scores = await existingScores(pool, target);
    const currentEvaluation = await latestDemoEvaluation(pool, target);
    const resources = await existingResources(pool, target);
    const scoreMarker = demoEvaluationSource(target);
    const priorScore = scores.find((score) => score.source === scoreMarker);
    const calculation = evaluationCalculation(target);
    if (
      priorScore &&
      (Number(priorScore.air_score) !== calculation.scores.air ||
        Number(priorScore.water_score) !== calculation.scores.water ||
        Number(priorScore.soil_score) !== calculation.scores.soil ||
        Number(priorScore.ecology_score) !== calculation.scores.ecology ||
        Number(priorScore.garbage_score) !== calculation.scores.garbage ||
        Number(priorScore.agriculture_score) !== calculation.scores.agriculture ||
        Number(priorScore.total_score) !== calculation.totalScore)
    )
      throw new Error(`已存在的演示评价与本脚本预期内容不一致，拒绝更新：${target.villageName}`);
    const currentScores = currentEvaluation
      ? [
          currentEvaluation.air_score,
          currentEvaluation.water_score,
          currentEvaluation.soil_score,
          currentEvaluation.ecology_score,
          currentEvaluation.garbage_score,
          currentEvaluation.agriculture_score,
        ].map((score) => (score === null ? null : Number(score)))
      : [];
    const currentMaximumLead =
      currentScores.length === 6 && currentScores.every((score) => score !== null)
        ? Math.round(
            Math.max(
              ...currentScores.map(
              (score) =>
                score! -
                (currentScores.reduce((sum, value) => sum + Number(value), 0) - score!) / 5,
              ),
            ) * 100,
          ) / 100
        : null;
    const plannedResources = target.resources.map((resource) => {
      assertNoNameCollision(target, resources, resource);
      const prior = resources.find(
        (item) =>
          item.name === resource.name &&
          parseJson(item.data_provenance)?.verificationNote ===
          demoResourceVerificationNote(target, resource),
      );
      return {
        key: resource.key,
        name: resource.name,
        action: prior ? 'already-present' : 'insert',
        priceValue: 0,
        priceMeaning: '未报价演示占位，不表示免费或实际价格',
        coordinates: null,
        evidenceStatus: 'demo',
      };
    });
    const simulatedPipeline = plannedMatch(
      target,
      village,
      resources,
      target.resources.filter((resource) =>
        plannedResources.some((planned) => planned.key === resource.key && planned.action === 'insert'),
      ),
    );
    const targetResourceNames = new Set<string>(target.resources.map((resource) => resource.name));
    const simulatedTargetRecommendations = simulatedPipeline.recommendations.filter((item) =>
      targetResourceNames.has(item.resourceName),
    );
    if (
      simulatedTargetRecommendations.length !== target.resources.length ||
      new Set(simulatedTargetRecommendations.map((item) => item.experienceType.id)).size < 2
    )
      throw new Error(`现有生态匹配规则无法覆盖计划资源，拒绝准备空结果数据：${target.villageName}`);
    output.push({
      villageId: village.id,
      villageName: village.name,
      scenario: target.scenario,
      currentEvaluation: currentEvaluation
        ? {
            id: currentEvaluation.id,
            recordDate: currentEvaluation.record_date,
            source: currentEvaluation.source,
            scoreCompleteness: currentScores.filter((score) => score !== null).length,
            maximumDimensionLead: currentMaximumLead,
          }
        : null,
      existingScenarioEvaluationCount: scores.length,
      appendedEvaluation: {
        action: priorScore ? 'already-present' : 'insert',
        source: scoreMarker,
        scores: target.scores,
        totalScoreFromExistingCalculator: calculation.totalScore,
        levelFromExistingCalculator: calculation.level,
        dimensionLead: simulatedPipeline.strengths.find((item) =>
          target.scenario === 'water' ? item.dimension === 'water' : item.dimension === 'ecology',
        )?.leadOverOtherDimensions,
        note: '固定合成分项用于本地规则联调；不修改旧记录，不代表真实监测结果。',
      },
      resources: plannedResources,
      simulatedPipeline,
      expectedMatchedDemoResourceCount: target.resources.length,
    });
  }
  return output;
}

async function applySeed(pool: Pool, selected: Awaited<ReturnType<typeof planEcoExperienceDemo>>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const databaseRows = await rows<RowDataPacket>(connection, 'SELECT DATABASE() AS name');
    if (databaseRows[0]?.name !== 'rural_tourism')
      throw new Error('当前数据库不是固定演示目标 rural_tourism，停止写入。');

    for (let index = 0; index < ECO_EXPERIENCE_DEMO_TARGETS.length; index++) {
      const target = ECO_EXPERIENCE_DEMO_TARGETS[index]!;
      const village = await targetVillage(connection, target, true);
      const scores = await existingScores(connection, target, true);
      const resources = await existingResources(connection, target, true);
      const markerSource = demoEvaluationSource(target);
      const expected = selected[index]!;
      const calc = evaluationCalculation(target);
      if (expected.appendedEvaluation.action === 'insert') {
        if (scores.some((score) => score.source === markerSource))
          throw new Error(`评分标记并发冲突，重新运行 dry-run 后再试：${target.villageName}`);
        await connection.execute<ResultSetHeader>(
          `INSERT INTO environmental_scores
           (village_id,raw_data_id,air_score,water_score,soil_score,ecology_score,garbage_score,agriculture_score,total_score,level,status,source_type,source,rule_version,record_date,input_mode,scoring_details,created_by)
           VALUES (?,NULL,?,?,?,?,?,?,?,?,?,'demo',?,'eco-demo-v1',UTC_DATE(),'legacy',?,NULL)`,
          [
            target.villageId,
            ...(['air', 'water', 'soil', 'ecology', 'garbage', 'agriculture'] as const).map(
              (dimension) => calc.scores[dimension],
            ),
            calc.totalScore,
            calc.level,
            calc.status,
            markerSource,
            JSON.stringify(calc.details),
          ],
        );
      }
      for (const resource of target.resources) {
        assertNoNameCollision(target, resources, resource);
        const exists = resources.some(
          (item) =>
            item.name === resource.name &&
            parseJson(item.data_provenance)?.verificationNote ===
            demoResourceVerificationNote(target, resource),
        );
        if (exists) continue;
        const [inserted] = await connection.execute<ResultSetHeader>(
          `INSERT INTO scenic_spots(village_id,name,description,price,unit,status,data_provenance)
           VALUES(?,?,?,0,'演示未报价', 'active', ?)`,
          [target.villageId, resource.name, resource.description, JSON.stringify(provenance(target, resource))],
        );
        const metadata = {
          ...provenance(target, resource),
          contentHash: contentHash({
            id: inserted.insertId,
            village_id: target.villageId,
            name: resource.name,
            description: resource.description,
            price: 0,
            unit: '演示未报价',
            status: 'active',
          }),
        };
        await connection.execute<ResultSetHeader>(
          'UPDATE scenic_spots SET data_provenance=? WHERE id=? AND village_id=? AND name=?',
          [JSON.stringify(metadata), inserted.insertId, target.villageId, resource.name],
        );
      }
      if (village.source_type !== 'demo') throw new Error('目标乡村状态变化，事务回滚。');
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function clean(pool: Pool, apply: boolean) {
  if (apply) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const target of ECO_EXPERIENCE_DEMO_TARGETS) {
        await targetVillage(connection, target, true);
        const resources = await existingResources(connection, target, true);
        const ids = resources
          .filter((resource) =>
            target.resources.some(
              (planned) =>
                parseJson(resource.data_provenance)?.verificationNote ===
                demoResourceVerificationNote(target, planned),
            ),
          )
          .map((resource) => Number(resource.id));
        if (ids.length)
          await connection.execute<ResultSetHeader>(
            `DELETE FROM scenic_spots WHERE village_id=? AND id IN (${ids.map(() => '?').join(',')})`,
            [target.villageId, ...ids],
          );
        const source = demoEvaluationSource(target);
        await connection.execute<ResultSetHeader>(
          `DELETE FROM environmental_scores WHERE village_id=? AND source_type='demo' AND source=?`,
          [target.villageId, source],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return;
  }
  const report = [];
  for (const target of ECO_EXPERIENCE_DEMO_TARGETS) {
    await targetVillage(pool, target);
    const scores = await existingScores(pool, target);
    const resources = await existingResources(pool, target);
    report.push({
      villageId: target.villageId,
      villageName: target.villageName,
      matchingScores: scores.filter((score) => score.source === demoEvaluationSource(target)).length,
      matchingResources: resources
        .filter((resource) =>
          target.resources.some(
            (planned) =>
              parseJson(resource.data_provenance)?.verificationNote ===
              demoResourceVerificationNote(target, planned),
          ),
        )
        .map(({ id, name }) => ({ id, name })),
    });
  }
  console.info(JSON.stringify({ cleanupPreview: true, rowsEligibleForDeletion: report }, null, 2));
}

function parseArguments(args: string[]) {
  const dryRun = args.includes('--dry-run');
  const apply = args.includes('--apply');
  const cleanMode = args.includes('--clean');
  if (args.includes('--help')) {
    console.info(
      '用法：pnpm db:seed:eco-experience-demo -- --dry-run | --apply | --clean --dry-run | --clean --apply',
    );
    process.exit(0);
  }
  if (dryRun === apply || args.some((arg) => !['--dry-run', '--apply', '--clean'].includes(arg)))
    throw new Error('必须且只能选择 --dry-run 或 --apply；清理须额外指定 --clean。');
  return { dryRun, apply, cleanMode };
}

async function main() {
  const env = parseEnv(process.env);
  const args = parseArguments(process.argv.slice(2));
  if (
    !env.databaseEnabled ||
    env.mode !== 'development' ||
    env.database.database !== 'rural_tourism' ||
    !['127.0.0.1', '::1', 'localhost'].includes(env.database.host)
  )
    throw new Error('脚本仅允许开发模式下连接本机 rural_tourism 演示数据库。');
  if (args.apply && !env.ecoExperienceDemoEnabled)
    throw new Error('应用演示数据前，须在本机 .env 显式设置 ECO_EXPERIENCE_DEMO_ENABLED=true。');
  const pool = createDatabase(env.database);
  try {
    const database = await rows<RowDataPacket>(pool, 'SELECT DATABASE() AS name');
    if (database[0]?.name !== 'rural_tourism')
      throw new Error('数据库身份校验失败；拒绝运行演示数据脚本。');
    if (args.cleanMode) {
      await clean(pool, args.apply);
      if (args.apply) console.info('仅清理带本脚本固定标记的记录；其他业务数据未触及。');
      return;
    }
    const report = await planEcoExperienceDemo(pool);
    console.info(
      JSON.stringify(
        {
          mode: args.dryRun ? 'dry-run' : 'apply',
          database: 'rural_tourism',
          seedId: ECO_EXPERIENCE_DEMO_SEED_ID,
          writesPerformed: args.dryRun ? false : null,
          writesPending: args.apply,
          targets: report,
          totals: {
            evaluationsToInsert: report.filter((item) => item.appendedEvaluation.action === 'insert').length,
            resourcesToInsert: report.reduce(
              (sum, item) => sum + item.resources.filter((resource) => resource.action === 'insert').length,
              0,
            ),
          },
        },
        null,
        2,
      ),
    );
    if (args.apply) {
      await applySeed(pool, report);
      console.info('事务完成：只追加固定标记演示评分与景点资源，没有改写旧评分或真实乡村。');
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error: unknown) => {
    if (error instanceof Error && 'sql' in error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : 'DB_ERROR';
      console.error(`数据库操作失败（${code}）：${error.message}；当前事务已回滚。`);
    } else {
      console.error(
        error instanceof Error
          ? error.message
          : '演示数据脚本失败；未执行全量 seed、迁移或重置。',
      );
    }
    process.exitCode = 1;
  });
}

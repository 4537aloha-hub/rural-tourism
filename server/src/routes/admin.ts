import { Router } from 'express';
import { authenticated, administrator, systemAdministrator } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.js';
import type { TourismRepository } from '../repositories/tourism.js';
import { AdminRepository } from '../repositories/admin.js';
import { IngestionRepository } from '../repositories/ingestion.js';
import { CorrectionRepository } from '../repositories/correction.js';
import {
  listCorrectionsQuerySchema,
  handleCorrectionSchema,
} from '../validators/correction.js';
import {
  nationalKeyVillageSeeds,
  toNationalKeyVillagesCsv,
  MCT_FIRST_BATCH_TITLE,
  MCT_FIRST_BATCH_REF,
  MCT_FIRST_BATCH_URL,
  MCT_FIRST_BATCH_PUBLISHED_ON,
} from '../data/nationalKeyVillages.js';
import {
  ingestionRequestSchema,
  geoEnrichRequestSchema,
  resolveIngestionSeeds,
} from '../validators/ingestion.js';
import {
  adminListSchema,
  villageFormSchema,
  resourceFormSchema,
  administratorFormSchema,
} from '../validators/admin.js';
import { pathId } from '../validators/tourism.js';
import { evaluationHistorySchema } from '../validators/evaluation.js';
import { saveProvenanceSchema } from '../validators/provenance.js';
import { dataQualityQuerySchema } from '../validators/dataQuality.js';
import { reviewInputSchema, reviewKindSchema } from '../validators/provenanceReview.js';
import {
  DEFAULT_RECOMMENDATION_WEIGHTS,
  RECOMMENDATION_RULE_VERSION,
} from '../config/recommendation.js';
export function adminRoutes(
  tourism: TourismRepository,
  auth: AuthService,
  options: { tencentMapKey?: string } = {},
) {
  const router = Router(),
    repository = new AdminRepository(tourism),
    ingestion = new IngestionRepository(tourism, options.tencentMapKey ?? ''),
    corrections = new CorrectionRepository(tourism);
  const success = (data: unknown) => ({ code: 0, message: 'success', data });
  router.use(authenticated(auth), administrator);
  router.get('/ingestion/presets', systemAdministrator, (_req, res) => {
    const provinces = [...new Set(nationalKeyVillageSeeds.map((seed) => seed.province))];
    res.json(
      success({
        tencentMapConfigured: ingestion.tencentMapConfigured,
        presets: [
          {
            id: 'national-31',
            title: '第一批全国乡村旅游重点村（31省代表名录）',
            sourceTitle: MCT_FIRST_BATCH_TITLE,
            materialRef: MCT_FIRST_BATCH_REF,
            sourceUrl: MCT_FIRST_BATCH_URL,
            publishedOn: MCT_FIRST_BATCH_PUBLISHED_ON,
            totalCount: nationalKeyVillageSeeds.length,
            provinces,
            items: nationalKeyVillageSeeds.map((seed) => ({
              identityKey: seed.identityKey,
              province: seed.province,
              name: seed.form.name,
              subtitle: seed.form.subtitle,
              address: seed.form.address,
              batch: seed.batch,
            })),
          },
        ],
        sampleCsv: toNationalKeyVillagesCsv(nationalKeyVillageSeeds.slice(0, 6)),
      }),
    );
  });
  router.post('/ingestion/preview', systemAdministrator, async (req, res) => {
    const request = ingestionRequestSchema.parse(req.body);
    const seeds = resolveIngestionSeeds(request);
    res.json(success(await ingestion.previewImport(seeds)));
  });
  router.post('/ingestion/apply', systemAdministrator, async (req, res) => {
    const request = ingestionRequestSchema.parse(req.body);
    const seeds = resolveIngestionSeeds(request);
    res.json(success(await ingestion.applyImport(req.actor!.id, seeds)));
  });
  router.post('/villages/:id/enrich-geo', async (req, res) => {
    const villageId = pathId.parse(req.params.id);
    const payload = geoEnrichRequestSchema.parse(req.body ?? {});
    res.json(success(await ingestion.enrichVillageGeo(req.actor!.id, villageId, payload)));
  });
  router.get('/corrections', async (req, res) => {
    const query = listCorrectionsQuerySchema.parse(req.query);
    res.json(success(await corrections.listForAdmin(req.actor!.id, query)));
  });
  router.put('/corrections/:correctionId', async (req, res) => {
    const correctionId = pathId.parse(req.params.correctionId);
    const input = handleCorrectionSchema.parse(req.body);
    res.json(success(await corrections.handle(req.actor!.id, correctionId, input)));
  });
  router.get('/villages/:id/source-reviews', async (req, res) =>
    res.json(success(await repository.sourceReviews(req.actor!.id, pathId.parse(req.params.id)))),
  );
  router.post(
    '/villages/:id/source-reviews/:kind/:targetId',
    systemAdministrator,
    async (req, res) =>
      res.json(
        success(
          await repository.reviewSource(
            req.actor!.id,
            pathId.parse(req.params.id),
            reviewKindSchema.parse(req.params.kind),
            pathId.parse(req.params.targetId),
            reviewInputSchema.parse(req.body),
          ),
        ),
      ),
  );
  router.get('/data-quality', async (req, res) =>
    res.json(
      success(await repository.dataQuality(req.actor!.id, dataQualityQuerySchema.parse(req.query))),
    ),
  );
  router.get('/statistics', async (req, res) => {
    evaluationHistorySchema.pick({}).parse(req.query);
    res.json(success(await repository.statistics(req.actor!.id)));
  });
  router.get('/recommendation-rule', (_req, res) =>
    res.json(
      success({ version: RECOMMENDATION_RULE_VERSION, weights: DEFAULT_RECOMMENDATION_WEIGHTS }),
    ),
  );
  router.get('/villages', async (req, res) =>
    res.json(success(await repository.list(req.actor!.id, adminListSchema.parse(req.query)))),
  );
  router.get('/villages/:id', async (req, res) =>
    res.json(
      success(
        await repository.detail(
          req.actor!.id,
          pathId.parse(req.params.id),
          evaluationHistorySchema.parse(req.query),
        ),
      ),
    ),
  );
  router.post('/villages', systemAdministrator, async (req, res) =>
    res
      .status(201)
      .json(
        success(
          await repository.saveVillage(req.actor!.id, null, villageFormSchema.parse(req.body)),
        ),
      ),
  );
  router.put('/villages/:id', async (req, res) =>
    res.json(
      success(
        await repository.saveVillage(
          req.actor!.id,
          pathId.parse(req.params.id),
          villageFormSchema.parse(req.body),
        ),
      ),
    ),
  );
  for (const kind of ['village', 'scenic-spots', 'homestays', 'foods', 'activities'] as const) {
    const path =
      kind === 'village'
        ? '/villages/:id/provenance'
        : `/villages/:id/${kind}/:resourceId/provenance`;
    router.put(path, async (req, res) => {
      const villageId = pathId.parse(req.params.id),
        id = kind === 'village' ? villageId : pathId.parse(req.params.resourceId),
        input = saveProvenanceSchema.parse(req.body);
      res.json(
        success(
          await repository.saveProvenance(
            req.actor!.id,
            villageId,
            kind,
            id,
            input.version,
            input.provenance,
          ),
        ),
      );
    });
  }
  for (const kind of ['scenic-spots', 'homestays', 'foods'] as const) {
    router.post(`/villages/:id/${kind}`, async (req, res) =>
      res
        .status(201)
        .json(
          success(
            await repository.saveResource(
              req.actor!.id,
              pathId.parse(req.params.id),
              kind,
              null,
              resourceFormSchema.parse(req.body),
            ),
          ),
        ),
    );
    router.put(`/villages/:id/${kind}/:resourceId`, async (req, res) =>
      res.json(
        success(
          await repository.saveResource(
            req.actor!.id,
            pathId.parse(req.params.id),
            kind,
            pathId.parse(req.params.resourceId),
            resourceFormSchema.parse(req.body),
          ),
        ),
      ),
    );
  }
  router.get('/users', systemAdministrator, async (req, res) =>
    res.json(success(await repository.users(req.actor!.id, adminListSchema.parse(req.query)))),
  );
  router.post('/users', systemAdministrator, async (req, res) =>
    res
      .status(201)
      .json(
        success(
          await repository.createAdministrator(
            req.actor!.id,
            administratorFormSchema.parse(req.body),
          ),
        ),
      ),
  );
  router.get('/audits', systemAdministrator, async (req, res) =>
    res.json(
      success(await repository.audits(req.actor!.id, evaluationHistorySchema.parse(req.query))),
    ),
  );
  return router;
}

import { Router } from 'express';
import { authenticated, administrator, systemAdministrator } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.js';
import type { TourismRepository } from '../repositories/tourism.js';
import { AdminRepository } from '../repositories/admin.js';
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
export function adminRoutes(tourism: TourismRepository, auth: AuthService) {
  const router = Router(),
    repository = new AdminRepository(tourism);
  const success = (data: unknown) => ({ code: 0, message: 'success', data });
  router.use(authenticated(auth), administrator);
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

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { TourismRepository, ResourceKind } from '../repositories/tourism.js';
import { publicUser, type AuthService } from '../services/auth.js';
import { authenticated, administrator, systemAdministrator } from '../middlewares/auth.js';
import { HttpError } from '../utils/errors.js';
import { RecommendationService } from '../services/recommendation.js';
import { EvaluationService } from '../services/evaluation.js';
import { ComparisonService } from '../services/comparison.js';
import { comparisonSchema } from '../validators/comparison.js';
import { adminRoutes } from './admin.js';
import { travelRoutes } from './travel.js';
import {
  ENVIRONMENT_WEIGHTS,
  METRIC_RULES,
  RAW_RULE_NOTICE,
  RAW_RULE_VERSION,
  SCORE_RULE_VERSION,
  RESOURCE_WEIGHTS,
  RESOURCE_RULE_VERSION,
} from '../config/evaluation.js';
import {
  environmentInputSchema,
  evaluationHistorySchema,
  recalculateSchema,
  resourceEvaluationSchema,
} from '../validators/evaluation.js';
import { recommendationHistorySchema, recommendationSchema } from '../validators/recommendation.js';
import {
  adminLoginSchema,
  loginSchema,
  favoriteSchema,
  grantSchema,
  listSchema,
  pathId,
  preferencesSchema,
  profileSchema,
  resourceUpdateSchema,
  userStateSchema,
  villageUpdateSchema,
} from '../validators/tourism.js';
const success = (data: unknown) => ({ code: 0, message: 'success', data });
export function apiRoutes(repository: TourismRepository, auth: AuthService) {
  // 个人资料及开发期可变数据不使用浏览器缓存。
  const router = Router(),
    loginLimit = rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        res.status(429).json({ code: 42900, message: '登录尝试过于频繁，请稍后再试', data: null }),
    });
  const requireUser = authenticated(auth);
  const recommendations = new RecommendationService(repository);
  const evaluations = new EvaluationService(repository);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/environment/rules', (_req, res) =>
    res.json(
      success({
        weights: ENVIRONMENT_WEIGHTS,
        raw: { version: RAW_RULE_VERSION, notice: RAW_RULE_NOTICE, metrics: METRIC_RULES },
        scores: { version: SCORE_RULE_VERSION },
        resource: { version: RESOURCE_RULE_VERSION, weights: RESOURCE_WEIGHTS },
      }),
    ),
  );
  router.get('/villages/:id/environment/history', async (req, res) =>
    res.json(
      success(
        await evaluations.history(
          pathId.parse(req.params.id),
          evaluationHistorySchema.parse(req.query),
        ),
      ),
    ),
  );
  router.post('/admin/villages/:id/environment', requireUser, administrator, async (req, res) =>
    res
      .status(201)
      .json(
        success(
          await evaluations.record(
            req.actor!.id,
            pathId.parse(req.params.id),
            environmentInputSchema.parse(req.body),
          ),
        ),
      ),
  );
  router.post(
    '/admin/villages/:id/environment/:rawId/recalculate',
    requireUser,
    administrator,
    async (req, res) => {
      recalculateSchema.parse(req.body);
      res
        .status(201)
        .json(
          success(
            await evaluations.recalculate(
              req.actor!.id,
              pathId.parse(req.params.id),
              pathId.parse(req.params.rawId),
            ),
          ),
        );
    },
  );
  router.post(
    '/admin/villages/:id/resource-evaluation',
    requireUser,
    administrator,
    async (req, res) =>
      res
        .status(201)
        .json(
          success(
            await evaluations.resource(
              req.actor!.id,
              pathId.parse(req.params.id),
              resourceEvaluationSchema.parse(req.body),
            ),
          ),
        ),
  );
  router.post('/auth/login', loginLimit, async (req, res) => {
    const input = loginSchema.parse(req.body);
    res.json(
      success(
        input.mode === 'demo' ? await auth.demo(input.demoKey) : await auth.wechat(input.code),
      ),
    );
  });
  router.post('/admin/auth/login', loginLimit, async (req, res) => {
    const input = adminLoginSchema.parse(req.body);
    res.json(success(await auth.admin(input.username, input.password)));
  });
  router.use('/admin/management', adminRoutes(repository, auth));
  router.use(travelRoutes(repository, auth));
  router.get('/tags', async (_req, res) => res.json(success(await repository.tags())));
  router.post('/village-comparisons', async (req, res) =>
    res.json(
      success(await new ComparisonService(repository).compare(comparisonSchema.parse(req.body))),
    ),
  );
  router.post('/recommendations', async (req, res) => {
    const actor =
      req.get('authorization') === undefined
        ? undefined
        : await auth.authenticate(req.get('authorization'));
    res.json(
      success(await recommendations.generate(recommendationSchema.parse(req.body), actor?.id)),
    );
  });
  router.get('/recommendations', requireUser, async (req, res) =>
    res.json(
      success(
        await recommendations.history(req.actor!.id, recommendationHistorySchema.parse(req.query)),
      ),
    ),
  );
  router.get('/villages', async (req, res) =>
    res.json(success(await repository.list(listSchema.parse(req.query)))),
  );
  router.get('/villages/:id', async (req, res) =>
    res.json(success(await repository.village(pathId.parse(req.params.id)))),
  );
  router.get('/villages/:id/environment', async (req, res) => {
    const id = pathId.parse(req.params.id);
    await repository.village(id);
    res.json(success(await repository.environment(id)));
  });
  for (const kind of ['scenic-spots', 'homestays', 'foods'] as const) {
    router.get(`/villages/:id/${kind}`, async (req, res) => {
      const id = pathId.parse(req.params.id);
      await repository.village(id);
      res.json(success({ items: await repository.resources(kind, id) }));
    });
    router.get(`/${kind}/:id`, async (req, res) =>
      res.json(success(await repository.resource(kind, pathId.parse(req.params.id)))),
    );
  }
  router.get('/user/profile', requireUser, (req, res) => res.json(success(req.actor)));
  router.put('/user/profile', requireUser, async (req, res) => {
    const input = profileSchema.parse(req.body);
    const user = await repository.profile(req.actor!.id, input.nickname);
    if (!user) throw new HttpError(401, '身份已失效');
    res.json(success(publicUser(user)));
  });
  router.get('/user/preferences', requireUser, async (req, res) => {
    listSchema.pick({}).parse(req.query);
    res.json(success(await repository.preferences(req.actor!.id)));
  });
  router.put('/user/preferences', requireUser, async (req, res) =>
    res.json(
      success(await repository.savePreferences(req.actor!.id, preferencesSchema.parse(req.body))),
    ),
  );
  router.get('/favorites', requireUser, async (req, res) => {
    listSchema.pick({}).parse(req.query);
    res.json(success(await repository.favorites(req.actor!.id)));
  });
  router.post('/favorites', requireUser, async (req, res) =>
    res.json(
      success(
        await repository.favorite(req.actor!.id, favoriteSchema.parse(req.body).villageId, true),
      ),
    ),
  );
  router.delete('/favorites/:id', requireUser, async (req, res) =>
    res.json(success(await repository.favorite(req.actor!.id, pathId.parse(req.params.id), false))),
  );
  router.get('/admin/villages', requireUser, administrator, async (req, res) =>
    res.json(success(await repository.list(listSchema.parse(req.query), req.actor))),
  );
  router.put('/admin/villages/:id', requireUser, administrator, async (req, res) =>
    res.json(
      success(
        await repository.updateVillage(
          req.actor!.id,
          pathId.parse(req.params.id),
          villageUpdateSchema.parse(req.body),
        ),
      ),
    ),
  );
  for (const kind of ['scenic-spots', 'homestays', 'foods'] as ResourceKind[]) {
    router.put(`/admin/${kind}/:id`, requireUser, administrator, async (req, res) =>
      res.json(
        success(
          await repository.updateResource(
            req.actor!.id,
            kind,
            pathId.parse(req.params.id),
            resourceUpdateSchema.parse(req.body),
          ),
        ),
      ),
    );
  }
  router.put(
    '/admin/villages/:id/administrators',
    requireUser,
    systemAdministrator,
    async (req, res) =>
      res.json(
        success(
          await repository.grant(
            req.actor!.id,
            grantSchema.parse(req.body).userId,
            pathId.parse(req.params.id),
            true,
          ),
        ),
      ),
  );
  router.delete(
    '/admin/villages/:id/administrators/:userId',
    requireUser,
    systemAdministrator,
    async (req, res) =>
      res.json(
        success(
          await repository.grant(
            req.actor!.id,
            pathId.parse(req.params.userId),
            pathId.parse(req.params.id),
            false,
          ),
        ),
      ),
  );
  router.put('/admin/users/:id/status', requireUser, systemAdministrator, async (req, res) =>
    res.json(
      success(
        await repository.setUserState(
          req.actor!.id,
          pathId.parse(req.params.id),
          userStateSchema.parse(req.body).status,
        ),
      ),
    ),
  );
  return router;
}

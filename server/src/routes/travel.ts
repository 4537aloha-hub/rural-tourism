import { Router } from 'express';
import { authenticated, administrator } from '../middlewares/auth.js';
import type { AuthService } from '../services/auth.js';
import type { TourismRepository } from '../repositories/tourism.js';
import { TravelRepository } from '../repositories/travel.js';
import { RecommendationRepository } from '../repositories/recommendation.js';
import { pathId } from '../validators/tourism.js';
import {
  travelPageSchema,
  adminReviewPageSchema,
  visitSchema,
  reviewSchema,
  reviewDecisionSchema,
  activitySchema,
  tripInputSchema,
} from '../validators/travel.js';
const success = (data: unknown) => ({ code: 0, message: 'success', data });
export function travelRoutes(tourism: TourismRepository, auth: AuthService) {
  const router = Router(),
    repo = new TravelRepository(tourism),
    user = authenticated(auth);
  router.get('/recommendations/:id', user, async (req, res) =>
    res.json(
      success(
        await new RecommendationRepository(tourism.pool, tourism.includeDemoData).detail(
          req.actor!.id,
          pathId.parse(req.params.id),
        ),
      ),
    ),
  );
  router.get('/villages/:id/activities', async (req, res) =>
    res.json(success(await repo.activities(pathId.parse(req.params.id)))),
  );
  router.get('/activities/:id', async (req, res) =>
    res.json(success(await repo.activity(pathId.parse(req.params.id)))),
  );
  router.get('/villages/:id/reviews', async (req, res) =>
    res.json(
      success(await repo.reviews(pathId.parse(req.params.id), travelPageSchema.parse(req.query))),
    ),
  );
  router.get('/villages/:id/reviews/mine', user, async (req, res) =>
    res.json(success(await repo.ownReview(req.actor!.id, pathId.parse(req.params.id)))),
  );
  router.put('/villages/:id/reviews/mine', user, async (req, res) =>
    res.json(
      success(
        await repo.saveReview(
          req.actor!.id,
          pathId.parse(req.params.id),
          reviewSchema.parse(req.body),
        ),
      ),
    ),
  );
  router.delete('/villages/:id/reviews/mine', user, async (req, res) =>
    res.json(success(await repo.withdrawReview(req.actor!.id, pathId.parse(req.params.id)))),
  );
  router.get('/admin/villages/:id/activities', user, administrator, async (req, res) =>
    res.json(success(await repo.activities(pathId.parse(req.params.id), req.actor!.id))),
  );
  router.post('/admin/villages/:id/activities', user, administrator, async (req, res) =>
    res
      .status(201)
      .json(
        success(
          await repo.saveActivity(
            req.actor!.id,
            pathId.parse(req.params.id),
            activitySchema.parse(req.body),
          ),
        ),
      ),
  );
  router.put('/admin/villages/:id/activities/:activityId', user, administrator, async (req, res) =>
    res.json(
      success(
        await repo.saveActivity(
          req.actor!.id,
          pathId.parse(req.params.id),
          activitySchema.parse(req.body),
          pathId.parse(req.params.activityId),
        ),
      ),
    ),
  );
  router.get('/admin/villages/:id/reviews', user, administrator, async (req, res) => {
    const q = adminReviewPageSchema.parse(req.query);
    res.json(success(await repo.reviews(pathId.parse(req.params.id), q, req.actor!.id, q.status)));
  });
  router.put('/admin/villages/:id/reviews/:reviewId', user, administrator, async (req, res) => {
    const input = reviewDecisionSchema.parse(req.body);
    res.json(
      success(
        await repo.moderate(
          req.actor!.id,
          pathId.parse(req.params.id),
          pathId.parse(req.params.reviewId),
          input.status,
          input.version,
        ),
      ),
    );
  });
  router.post('/history', user, async (req, res) =>
    res.json(success(await repo.recordVisit(req.actor!.id, visitSchema.parse(req.body).villageId))),
  );
  router.get('/history', user, async (req, res) =>
    res.json(success(await repo.history(req.actor!.id, travelPageSchema.parse(req.query)))),
  );
  router.delete('/history', user, async (req, res) => {
    travelPageSchema.pick({}).parse(req.query);
    res.json(success(await repo.clearHistory(req.actor!.id)));
  });
  router.post('/trips/preview', async (req, res) => {
    if (req.get('authorization') !== undefined) await auth.authenticate(req.get('authorization'));
    res.json(success(await repo.preview(tripInputSchema.parse(req.body))));
  });
  router.post('/trips', user, async (req, res) =>
    res
      .status(201)
      .json(success(await repo.saveTrip(req.actor!.id, tripInputSchema.parse(req.body)))),
  );
  router.get('/trips', user, async (req, res) =>
    res.json(success(await repo.trips(req.actor!.id, travelPageSchema.parse(req.query)))),
  );
  router.get('/trips/:id', user, async (req, res) =>
    res.json(success(await repo.trip(req.actor!.id, pathId.parse(req.params.id)))),
  );
  router.delete('/trips/:id', user, async (req, res) =>
    res.json(success(await repo.deleteTrip(req.actor!.id, pathId.parse(req.params.id)))),
  );
  return router;
}

import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { journeyService, validateLegConnections } from '../services/journey/journeyService';
import { monitoringService } from '../services/monitoring/monitoringService';
import {
  CreateJourneySchema,
  LegInputSchema,
  UpdateJourneySchema,
  ValidateConnectionsSchema,
} from '../validators/schemas';

export const journeyRouter = Router();

journeyRouter.use(requireAuth);

journeyRouter.post('/validate-connections', async (req, res, next) => {
  try {
    const body = ValidateConnectionsSchema.parse(req.body);
    const result = validateLegConnections(body.legs, {
      allowStationChange: body.allowDifferentStationTransfer,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

journeyRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = CreateJourneySchema.parse(req.body);
    const created = await journeyService.createJourney(req.user!.userId, body);
    if (body.activateImmediately) {
      const monitored = await monitoringService.runMonitoringCycleForJourney(
        req.user!.userId,
        created.journey.journeyId,
      );
      res.status(201).json({ success: true, data: monitored });
      return;
    }
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

journeyRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const list = await journeyService.listUserJourneys(req.user!.userId);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

journeyRouter.get('/:journeyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const agg = await journeyService.getUserJourney(req.user!.userId, String(req.params.journeyId));
    res.json({ success: true, data: agg });
  } catch (err) {
    next(err);
  }
});

journeyRouter.put('/:journeyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = UpdateJourneySchema.parse(req.body);
    const updated = await journeyService.updateJourney(
      req.user!.userId,
      String(req.params.journeyId),
      body,
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

journeyRouter.delete('/:journeyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    await journeyService.deleteJourney(req.user!.userId, String(req.params.journeyId));
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

journeyRouter.post('/:journeyId/legs', async (req: AuthenticatedRequest, res, next) => {
  try {
    const leg = LegInputSchema.parse(req.body);
    const updated = await journeyService.addLeg(
      req.user!.userId,
      String(req.params.journeyId),
      leg,
    );
    res.status(201).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

journeyRouter.put('/:journeyId/legs/:legId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const updates = LegInputSchema.partial().parse(req.body);
    const updated = await journeyService.updateLeg(
      req.user!.userId,
      String(req.params.journeyId),
      String(req.params.legId),
      updates,
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

journeyRouter.delete('/:journeyId/legs/:legId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const updated = await journeyService.removeLeg(
      req.user!.userId,
      String(req.params.journeyId),
      String(req.params.legId),
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

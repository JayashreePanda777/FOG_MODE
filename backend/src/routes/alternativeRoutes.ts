import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { journeyRepository } from '../repositories/journeyRepository';
import { alternativeService } from '../services/alternatives/alternativeService';
import { journeyService } from '../services/journey/journeyService';
import { notFound } from '../utils/errors';

export const alternativeRouter = Router();

alternativeRouter.use(requireAuth);

alternativeRouter.get('/:journeyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const agg = await journeyService.getUserJourney(
      req.user!.userId,
      String(req.params.journeyId),
    );
    res.json({ success: true, data: agg.alternatives });
  } catch (err) {
    next(err);
  }
});

alternativeRouter.get('/connection/:connectionId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const conn = await journeyRepository.getConnectionById(String(req.params.connectionId));
    if (!conn) throw notFound('Connection not found', 'CONNECTION_NOT_FOUND');
    const agg = await journeyService.getUserJourney(req.user!.userId, conn.journeyId);

    let alts = agg.alternatives.filter((a) => a.connectionId === conn.connectionId);
    if (alts.length === 0) {
      const prevLeg = agg.legs.find((l) => l.legId === conn.previousLegId);
      const nextLeg = agg.legs.find((l) => l.legId === conn.nextLegId);
      if (prevLeg && nextLeg) {
        alts = await alternativeService.generateAndRankAlternatives({
          journeyId: agg.journey.journeyId,
          connection: conn,
          previousLeg: prevLeg,
          nextLeg,
          riskLevel: conn.riskLevel,
          passengerLocation: agg.passengerLocation,
        });
      }
    }
    res.json({ success: true, data: alts });
  } catch (err) {
    next(err);
  }
});

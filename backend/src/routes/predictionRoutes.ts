import { Router } from 'express';
import { mlProvider } from '../integrations/ml-provider/mlProvider';
import {
  ConnectionRiskInputSchema,
  ETAPredictionInputSchema,
} from '../integrations/ml-provider/mlContracts';
import { AuthenticatedRequest, requireAuth } from '../middleware/authMiddleware';
import { journeyRepository } from '../repositories/journeyRepository';
import { journeyService } from '../services/journey/journeyService';
import { forbidden, notFound } from '../utils/errors';

export const predictionRouter = Router();

predictionRouter.use(requireAuth);

predictionRouter.get('/:journeyId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const agg = await journeyService.getUserJourney(
      req.user!.userId,
      String(req.params.journeyId),
    );
    res.json({ success: true, data: agg.predictions });
  } catch (err) {
    next(err);
  }
});

predictionRouter.get('/connection/:connectionId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const conn = await journeyRepository.getConnectionById(String(req.params.connectionId));
    if (!conn) throw notFound('Connection not found', 'CONNECTION_NOT_FOUND');
    const agg = await journeyService.getUserJourney(req.user!.userId, conn.journeyId);
    if (agg.journey.userId !== req.user!.userId) {
      throw forbidden('Access denied');
    }
    const preds = agg.predictions.filter((p) => p.connectionId === conn.connectionId);
    res.json({ success: true, data: { connection: conn, predictions: preds } });
  } catch (err) {
    next(err);
  }
});

/**
 * Contract endpoints prepared for direct external ML service testing/integration.
 */
predictionRouter.post('/ml-contract/eta', async (req, res, next) => {
  try {
    const input = ETAPredictionInputSchema.parse(req.body);
    const output = await mlProvider.predictArrivalTime(input);
    res.json({ success: true, data: output });
  } catch (err) {
    next(err);
  }
});

predictionRouter.post('/ml-contract/connection-risk', async (req, res, next) => {
  try {
    const input = ConnectionRiskInputSchema.parse(req.body);
    const output = await mlProvider.predictConnectionRisk(input);
    res.json({ success: true, data: output });
  } catch (err) {
    next(err);
  }
});

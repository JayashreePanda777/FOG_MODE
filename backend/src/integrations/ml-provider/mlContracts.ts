import { z } from 'zod';
import { RiskLevel } from '../../types/domain';

export const ETAPredictionInputSchema = z.object({
  journeyId: z.string(),
  legId: z.string(),
  trainNumber: z.string(),
  passengerLocation: z
    .object({
      latitude: z.number(),
      longitude: z.number(),
      updatedAt: z.string(),
    })
    .optional(),
  trainLocation: z
    .object({
      stationCode: z.string().optional(),
      stationName: z.string().optional(),
      lastUpdatedAt: z.string(),
    })
    .optional(),
  remainingDistanceKm: z.number().nonnegative(),
  scheduledArrival: z.string(),
  reportedDelayMinutes: z.number(),
  trainStatus: z.string(),
  isDataStale: z.boolean(),
});

export const ETAPredictionOutputSchema = z.object({
  predictedArrival: z.string(),
  estimatedRemainingMinutes: z.number().nonnegative(),
  predictionConfidence: z.number().min(0).max(1),
  modelVersion: z.string(),
  predictionSource: z.enum(['MOCK_ML_PLACEHOLDER', 'EXTERNAL_ML_SERVICE']),
  isMockPrediction: z.boolean(),

  // Additional information returned by the Python ML service
  predictionMethod: z.string().optional(),
  isTrainedModelPrediction: z.boolean().optional(),
  warning: z.string().nullable().optional(),
});

export const ConnectionRiskInputSchema = z.object({
  journeyId: z.string(),
  connectionId: z.string(),
  predictedArrival: z.string(),
  nextTrainDeparture: z.string(),
  estimatedPlatformTransferMinutes: z.number().nonnegative(),
  minimumRequiredTransferMinutes: z.number().nonnegative(),
  predictionConfidence: z.number().min(0).max(1),
  isDataStale: z.boolean(),
  incomingTrainStatus: z.string(),
  outgoingTrainStatus: z.string(),
});

export const ConnectionRiskOutputSchema = z.object({
  missProbability: z.number().min(0).max(1),
  riskLevel: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNKNOWN']),
  estimatedAvailableConnectionMinutes: z.number(),
  predictedDelayImpactMinutes: z.number(),
  explanation: z.string(),
  modelVersion: z.string(),
  predictionSource: z.enum(['MOCK_ML_PLACEHOLDER', 'EXTERNAL_ML_SERVICE']),
  isMockPrediction: z.boolean(),
});

export const AlternativeRankingInputSchema = z.object({
  journeyId: z.string(),
  connectionId: z.string(),
  currentRiskLevel: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL', 'UNKNOWN']),
  candidates: z.array(
    z.object({
      alternativeId: z.string(),
      alternativeType: z.string(),
      estimatedDurationMinutes: z.number(),
      estimatedCostInr: z.number().optional(),
      transferCount: z.number(),
      feasibilityStatus: z.string(),
      confidenceScore: z.number(),
    }),
  ),
});

export const AlternativeRankingOutputSchema = z.object({
  rankedIds: z.array(
    z.object({
      alternativeId: z.string(),
      rankScore: z.number().min(0).max(100),
    }),
  ),
  modelVersion: z.string(),
  predictionSource: z.enum(['MOCK_ML_PLACEHOLDER', 'EXTERNAL_ML_SERVICE']),
  isMockPrediction: z.boolean(),
});

export type ETAPredictionInput = z.infer<typeof ETAPredictionInputSchema>;
export type ETAPredictionOutput = z.infer<typeof ETAPredictionOutputSchema>;
export type ConnectionRiskInput = z.infer<typeof ConnectionRiskInputSchema>;
export type ConnectionRiskOutput = z.infer<typeof ConnectionRiskOutputSchema>;
export type AlternativeRankingInput = z.infer<typeof AlternativeRankingInputSchema>;
export type AlternativeRankingOutput = z.infer<typeof AlternativeRankingOutputSchema>;

export interface IMLPredictionProvider {
  predictArrivalTime(input: ETAPredictionInput): Promise<ETAPredictionOutput>;
  predictConnectionRisk(input: ConnectionRiskInput): Promise<ConnectionRiskOutput>;
  rankAlternatives(input: AlternativeRankingInput): Promise<AlternativeRankingOutput>;
}

export const RISK_SEVERITY_ORDER: Record<RiskLevel, number> = {
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  CRITICAL: 4,
  UNKNOWN: 2,
};

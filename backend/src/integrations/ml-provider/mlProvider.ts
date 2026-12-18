import axios from 'axios';
import { env } from '../../config/env';
import { addMinutes, diffMinutes } from '../../utils/geo';
import {
  AlternativeRankingInput,
  AlternativeRankingInputSchema,
  AlternativeRankingOutput,
  AlternativeRankingOutputSchema,
  ConnectionRiskInput,
  ConnectionRiskInputSchema,
  ConnectionRiskOutput,
  ConnectionRiskOutputSchema,
  ETAPredictionInput,
  ETAPredictionInputSchema,
  ETAPredictionOutput,
  ETAPredictionOutputSchema,
  IMLPredictionProvider,
} from './mlContracts';

/**
 * Placeholder ML provider for development & UI testing.
 * IMPORTANT: This is NOT an actual ML model (no Random Forest, XGBoost, neural net, etc.).
 * It provides deterministic contract-compliant mock outputs clearly flagged with
 * `isMockPrediction: true` and `predictionSource: 'MOCK_ML_PLACEHOLDER'`.
 */
class MockMLPredictionProvider implements IMLPredictionProvider {
  private readonly modelVersion = 'mock-contract-v0.1';

  async predictArrivalTime(rawInput: ETAPredictionInput): Promise<ETAPredictionOutput> {
    const input = ETAPredictionInputSchema.parse(rawInput);

    const predictedArrival = addMinutes(input.scheduledArrival, input.reportedDelayMinutes);
    const remainingMinutes = Math.max(0, diffMinutes(predictedArrival, new Date().toISOString()));
    const confidence = input.isDataStale ? 0.35 : 0.86;

    return ETAPredictionOutputSchema.parse({
      predictedArrival,
      estimatedRemainingMinutes: remainingMinutes,
      predictionConfidence: confidence,
      modelVersion: this.modelVersion,
      predictionSource: 'MOCK_ML_PLACEHOLDER',
      isMockPrediction: true,
    });
  }

  async predictConnectionRisk(rawInput: ConnectionRiskInput): Promise<ConnectionRiskOutput> {
    const input = ConnectionRiskInputSchema.parse(rawInput);

    if (input.isDataStale || input.incomingTrainStatus === 'UNKNOWN' || input.incomingTrainStatus === 'STALE') {
      return ConnectionRiskOutputSchema.parse({
        missProbability: 0.5,
        riskLevel: 'UNKNOWN',
        estimatedAvailableConnectionMinutes: 0,
        predictedDelayImpactMinutes: 0,
        explanation:
          'Train telemetry is stale or unavailable; cannot verify safe connection margin (estimated as UNKNOWN).',
        modelVersion: this.modelVersion,
        predictionSource: 'MOCK_ML_PLACEHOLDER',
        isMockPrediction: true,
      });
    }

    if (input.incomingTrainStatus === 'CANCELLED') {
      return ConnectionRiskOutputSchema.parse({
        missProbability: 0.99,
        riskLevel: 'CRITICAL',
        estimatedAvailableConnectionMinutes: -999,
        predictedDelayImpactMinutes: 999,
        explanation:
          'Incoming train is reported as CANCELLED; immediate alternative routing is required.',
        modelVersion: this.modelVersion,
        predictionSource: 'MOCK_ML_PLACEHOLDER',
        isMockPrediction: true,
      });
    }

    const totalSlack = diffMinutes(input.nextTrainDeparture, input.predictedArrival);
    const effectiveBuffer = totalSlack - input.estimatedPlatformTransferMinutes;
    const minRequired = input.minimumRequiredTransferMinutes;

    let riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    let missProbability: number;
    let explanation: string;

    if (totalSlack <= 0 || effectiveBuffer < 0) {
      riskLevel = 'CRITICAL';
      missProbability = 0.94;
      explanation = `Mock estimate: Predicted arrival leaves ${totalSlack} min before departure, which is below the ${input.estimatedPlatformTransferMinutes} min transfer requirement.`;
    } else if (effectiveBuffer < Math.max(5, Math.floor(minRequired * 0.5))) {
      riskLevel = 'HIGH';
      missProbability = 0.74;
      explanation = `Mock estimate: Only ${totalSlack} min total window (${effectiveBuffer} min after transfer), below recommended ${minRequired} min safety buffer.`;
    } else if (effectiveBuffer < minRequired + 10) {
      riskLevel = 'MODERATE';
      missProbability = 0.38;
      explanation = `Mock estimate: ${totalSlack} min window gives a narrow margin after ${input.estimatedPlatformTransferMinutes} min transfer; monitor closely.`;
    } else {
      riskLevel = 'LOW';
      missProbability = 0.08;
      explanation = `Mock estimate: ${totalSlack} min window provides comfortable margin over the ${minRequired} min required transfer buffer.`;
    }

    return ConnectionRiskOutputSchema.parse({
      missProbability,
      riskLevel,
      estimatedAvailableConnectionMinutes: totalSlack,
      predictedDelayImpactMinutes: Math.max(0, minRequired - effectiveBuffer),
      explanation,
      modelVersion: this.modelVersion,
      predictionSource: 'MOCK_ML_PLACEHOLDER',
      isMockPrediction: true,
    });
  }

  async rankAlternatives(rawInput: AlternativeRankingInput): Promise<AlternativeRankingOutput> {
    const input = AlternativeRankingInputSchema.parse(rawInput);

    const rankedIds = input.candidates.map((c) => {
      let score = 50;
      if (c.feasibilityStatus === 'FEASIBLE') score += 30;
      else if (c.feasibilityStatus === 'TIGHT') score += 12;
      else if (c.feasibilityStatus === 'UNVERIFIED') score += 5;
      else score -= 35;

      score -= Math.min(20, Math.floor(c.estimatedDurationMinutes / 20));
      score -= c.transferCount * 6;
      score += Math.round(c.confidenceScore * 15);
      return {
        alternativeId: c.alternativeId,
        rankScore: Math.max(0, Math.min(100, score)),
      };
    });

    rankedIds.sort((a, b) => b.rankScore - a.rankScore);

    return AlternativeRankingOutputSchema.parse({
      rankedIds,
      modelVersion: this.modelVersion,
      predictionSource: 'MOCK_ML_PLACEHOLDER',
      isMockPrediction: true,
    });
  }
}

/**
 * HTTP adapter for future external Python/FastAPI/SageMaker ML inference microservice.
 */
class ExternalMLServiceProvider implements IMLPredictionProvider {
  private readonly fallback = new MockMLPredictionProvider();

  private headers() {
    return env.mlServiceApiKey ? { 'x-api-key': env.mlServiceApiKey } : undefined;
  }

  async predictArrivalTime(input: ETAPredictionInput): Promise<ETAPredictionOutput> {
    if (!env.mlServiceUrl) return this.fallback.predictArrivalTime(input);
    try {
      const res = await axios.post(`${env.mlServiceUrl}/predict/eta`, input, {
        headers: this.headers(),
        timeout: 4000,
      });
      return ETAPredictionOutputSchema.parse({
        ...res.data,
        predictionSource: 'EXTERNAL_ML_SERVICE',
        isMockPrediction: false,
      });
    } catch {
      return this.fallback.predictArrivalTime(input);
    }
  }

  async predictConnectionRisk(input: ConnectionRiskInput): Promise<ConnectionRiskOutput> {
    if (!env.mlServiceUrl) return this.fallback.predictConnectionRisk(input);
    try {
      const res = await axios.post(`${env.mlServiceUrl}/predict/connection-risk`, input, {
        headers: this.headers(),
        timeout: 4000,
      });
      return ConnectionRiskOutputSchema.parse({
        ...res.data,
        predictionSource: 'EXTERNAL_ML_SERVICE',
        isMockPrediction: false,
      });
    } catch {
      return this.fallback.predictConnectionRisk(input);
    }
  }

  async rankAlternatives(input: AlternativeRankingInput): Promise<AlternativeRankingOutput> {
    if (!env.mlServiceUrl) return this.fallback.rankAlternatives(input);
    try {
      const res = await axios.post(`${env.mlServiceUrl}/predict/rank-alternatives`, input, {
        headers: this.headers(),
        timeout: 4000,
      });
      return AlternativeRankingOutputSchema.parse({
        ...res.data,
        predictionSource: 'EXTERNAL_ML_SERVICE',
        isMockPrediction: false,
      });
    } catch {
      return this.fallback.rankAlternatives(input);
    }
  }
}

export const mlProvider: IMLPredictionProvider =
  env.mlProviderMode === 'external'
    ? new ExternalMLServiceProvider()
    : new MockMLPredictionProvider();

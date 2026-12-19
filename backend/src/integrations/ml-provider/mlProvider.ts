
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

class MockMLPredictionProvider implements IMLPredictionProvider {
  private readonly modelVersion = 'mock-contract-v0.1';

  async predictArrivalTime(rawInput: ETAPredictionInput): Promise<ETAPredictionOutput> {
    const input = ETAPredictionInputSchema.parse(rawInput);

    const predictedArrival = addMinutes(input.scheduledArrival, input.reportedDelayMinutes);
    const remainingMinutes = Math.max(0, diffMinutes(predictedArrival, new Date().toISOString()));

    return ETAPredictionOutputSchema.parse({
      predictedArrival,
      estimatedRemainingMinutes: remainingMinutes,
      predictionConfidence: input.isDataStale ? 0.35 : 0.86,
      modelVersion: this.modelVersion,
      predictionSource: 'MOCK_ML_PLACEHOLDER',
      isMockPrediction: true,
      predictionMethod: 'mock_estimate',
      isTrainedModelPrediction: false,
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
        explanation: 'Train telemetry is stale or unavailable; connection safety cannot be verified.',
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
        explanation: 'Incoming train is reported as cancelled; alternative routing is required.',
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
      explanation = `Mock estimate: only ${totalSlack} minutes remain before departure.`;
    } else if (effectiveBuffer < Math.max(5, Math.floor(minRequired * 0.5))) {
      riskLevel = 'HIGH';
      missProbability = 0.74;
      explanation = `Mock estimate: ${effectiveBuffer} minutes remain after transfer, below the required buffer.`;
    } else if (effectiveBuffer < minRequired + 10) {
      riskLevel = 'MODERATE';
      missProbability = 0.38;
      explanation = 'Mock estimate: the connection has a narrow safety margin.';
    } else {
      riskLevel = 'LOW';
      missProbability = 0.08;
      explanation = 'Mock estimate: the connection has a comfortable safety margin.';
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

    const rankedIds = input.candidates.map((candidate) => {
      let score = 50;

      if (candidate.feasibilityStatus === 'FEASIBLE') score += 30;
      else if (candidate.feasibilityStatus === 'TIGHT') score += 12;
      else if (candidate.feasibilityStatus === 'UNVERIFIED') score += 5;
      else score -= 35;

      score -= Math.min(20, Math.floor(candidate.estimatedDurationMinutes / 20));
      score -= candidate.transferCount * 6;
      score += Math.round(candidate.confidenceScore * 15);

      return {
        alternativeId: candidate.alternativeId,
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

class ExternalMLServiceProvider implements IMLPredictionProvider {
  private readonly fallback = new MockMLPredictionProvider();

  private headers() {
    return env.mlServiceApiKey ? { 'x-api-key': env.mlServiceApiKey } : undefined;
  }

  async predictArrivalTime(rawInput: ETAPredictionInput): Promise<ETAPredictionOutput> {
    const input = ETAPredictionInputSchema.parse(rawInput);

    if (!env.mlServiceUrl) {
      return this.fallback.predictArrivalTime(input);
    }

    const now = new Date();
    const scheduledArrival = new Date(input.scheduledArrival);

    const schedLeftMin = Math.max(
      0,
      (scheduledArrival.getTime() - now.getTime()) / 60000,
    );

    const updateTimestamp = input.trainLocation?.lastUpdatedAt;
    const updateAgeMin = updateTimestamp
      ? Math.max(0, (now.getTime() - new Date(updateTimestamp).getTime()) / 60000)
      : 999;

    const request = {
      dist_left_km: input.remainingDistanceKm,
      recent_speed_kmh: null,
      current_delay_min: input.reportedDelayMinutes,
      sched_left_min: schedLeftMin,
      stops_left: null,
      hour: now.getUTCHours(),
      weekday: now.getUTCDay(),
      month: now.getUTCMonth() + 1,
      fog: null,
      update_age_min: updateAgeMin,
      feed_is_stale: input.isDataStale,
    };

    try {
      const response = await axios.post(
        `${env.mlServiceUrl.replace(/\/+$/, '')}/predict/eta`,
        request,
        {
          headers: this.headers(),
          timeout: 10000,
        },
      );

      const method = response.data.method;
      const trainedPrediction = method === 'realtime_quantile_model';

      return ETAPredictionOutputSchema.parse({
        ...response.data,
        predictionSource: 'EXTERNAL_ML_SERVICE',
        isMockPrediction: false,
        predictionMethod: method ?? 'unknown',
        isTrainedModelPrediction: trainedPrediction,
        warning:
          response.data.warning ??
          (!trainedPrediction
            ? 'The trained real-time model was not used. A timetable-based fallback estimate was returned.'
            : null),
      });
    } catch (error) {
      const message = axios.isAxiosError(error)
        ? error.message
        : 'Unknown ML service error';

      console.error('[ML] ETA service request failed:', message);

      // Preserve the existing application fallback, but label it honestly.
      return this.fallback.predictArrivalTime(input);
    }
  }

  async predictConnectionRisk(input: ConnectionRiskInput): Promise<ConnectionRiskOutput> {
    if (!env.mlServiceUrl) {
      return this.fallback.predictConnectionRisk(input);
    }

    try {
      const response = await axios.post(
        `${env.mlServiceUrl.replace(/\/+$/, '')}/predict/connection-risk`,
        input,
        { headers: this.headers(), timeout: 10000 },
      );

      return ConnectionRiskOutputSchema.parse({
        ...response.data,
        predictionSource: 'EXTERNAL_ML_SERVICE',
        isMockPrediction: false,
      });
    } catch {
      return this.fallback.predictConnectionRisk(input);
    }
  }

  async rankAlternatives(input: AlternativeRankingInput): Promise<AlternativeRankingOutput> {
    if (!env.mlServiceUrl) {
      return this.fallback.rankAlternatives(input);
    }

    try {
      const response = await axios.post(
        `${env.mlServiceUrl.replace(/\/+$/, '')}/predict/rank-alternatives`,
        input,
        { headers: this.headers(), timeout: 10000 },
      );

      return AlternativeRankingOutputSchema.parse({
        ...response.data,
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

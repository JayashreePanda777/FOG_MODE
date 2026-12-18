import { env } from '../../config/env';
import { localEventBus } from '../../events/eventBus';
import { handler as alertDispatcherHandler } from '../../lambdas/alertDispatcherHandler';
import { handler as connectionAssessorHandler } from '../../lambdas/connectionAssessorHandler';
import { handler as trainMonitorHandler } from '../../lambdas/trainMonitorHandler';
import { setDevTrainSimulation, TrainSimulationOverride } from '../../integrations/train-provider/trainProvider';
import { journeyRepository } from '../../repositories/journeyRepository';
import { JourneyAggregate } from '../../types/domain';
import { logger } from '../../utils/logger';
import { journeyService } from '../journey/journeyService';

let schedulerHandle: NodeJS.Timeout | null = null;
let busInitialized = false;

export function initializeEventDrivenPipeline(): void {
  if (busInitialized) return;
  busInitialized = true;

  localEventBus.register('ConnectionAssessmentRequested', async (event) => {
    if (event.detailType === 'ConnectionAssessmentRequested') {
      await connectionAssessorHandler({ detail: event.detail });
    }
  });

  localEventBus.register('JourneyAlertTriggered', async (event) => {
    if (event.detailType === 'JourneyAlertTriggered') {
      await alertDispatcherHandler({ detail: event.detail });
    }
  });

  logger.info('Initialized local EventBridge -> Lambda -> SNS pipeline');
}

export function startScheduledMonitoringLoop(): void {
  if (schedulerHandle || env.isTest) return;
  schedulerHandle = setInterval(async () => {
    try {
      await trainMonitorHandler({ detailType: 'fogmode.monitoring.tick' });
    } catch (err) {
      logger.error('Scheduled monitoring tick failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, env.monitoringIntervalMs);
  schedulerHandle.unref();
}

export const monitoringService = {
  async startMonitoring(userId: string, journeyId: string): Promise<JourneyAggregate> {
    await journeyService.getUserJourney(userId, journeyId);
    await journeyRepository.updateJourney(userId, journeyId, {
      journeyStatus: 'ACTIVE',
      monitoringEnabled: true,
    });
    await trainMonitorHandler({ detail: { journeyId } });
    return journeyService.getUserJourney(userId, journeyId);
  },

  async stopMonitoring(userId: string, journeyId: string): Promise<JourneyAggregate> {
    await journeyService.getUserJourney(userId, journeyId);
    await journeyRepository.updateJourney(userId, journeyId, {
      monitoringEnabled: false,
    });
    return journeyService.getUserJourney(userId, journeyId);
  },

  async runMonitoringCycleForJourney(userId: string, journeyId: string): Promise<JourneyAggregate> {
    await journeyService.getUserJourney(userId, journeyId);
    await trainMonitorHandler({ detail: { journeyId } });
    return journeyService.getUserJourney(userId, journeyId);
  },

  async simulateTrainCondition(
    userId: string,
    journeyId: string,
    params: {
      trainNumber: string;
      boardingDate: string;
      override: TrainSimulationOverride | null;
    },
  ): Promise<JourneyAggregate> {
    await journeyService.getUserJourney(userId, journeyId);
    setDevTrainSimulation(params.trainNumber, params.boardingDate, params.override);
    await trainMonitorHandler({ detail: { journeyId } });
    return journeyService.getUserJourney(userId, journeyId);
  },
};

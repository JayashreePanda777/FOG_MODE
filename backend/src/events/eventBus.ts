import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { env } from '../config/env';
import { DispatchAlertPayload } from '../services/notification/notificationService';
import { logger } from '../utils/logger';

export interface ConnectionAssessmentRequestedDetail {
  journeyId: string;
  userId: string;
  triggeredAt: string;
  correlationId: string;
}

export interface JourneyAlertTriggeredDetail {
  alert: DispatchAlertPayload;
  correlationId: string;
}

export type FogModeEvent =
  | {
      source: 'fogmode.monitoring';
      detailType: 'ConnectionAssessmentRequested';
      detail: ConnectionAssessmentRequestedDetail;
    }
  | {
      source: 'fogmode.assessor';
      detailType: 'JourneyAlertTriggered';
      detail: JourneyAlertTriggeredDetail;
    };

type LocalEventHandler = (event: FogModeEvent) => Promise<void>;

class LocalEventBridgeBus {
  private handlers = new Map<string, LocalEventHandler[]>();
  private readonly dlq: Array<{ event: FogModeEvent; error: string; failedAt: string }> = [];

  register(detailType: FogModeEvent['detailType'], handler: LocalEventHandler): void {
    const list = this.handlers.get(detailType) ?? [];
    list.push(handler);
    this.handlers.set(detailType, list);
  }

  async publish(event: FogModeEvent): Promise<void> {
    const list = this.handlers.get(event.detailType) ?? [];
    for (const handler of list) {
      let attempt = 0;
      let lastErr: unknown;
      while (attempt < 3) {
        try {
          await handler(event);
          lastErr = undefined;
          break;
        } catch (err) {
          attempt++;
          lastErr = err;
          logger.warn('Local EventBridge handler retry', {
            detailType: event.detailType,
            attempt,
          });
        }
      }
      if (lastErr) {
        this.dlq.push({
          event,
          error: lastErr instanceof Error ? lastErr.message : String(lastErr),
          failedAt: new Date().toISOString(),
        });
        logger.error('Event moved to local DLQ after retries', {
          detailType: event.detailType,
        });
      }
    }
  }

  getDeadLetterQueue() {
    return [...this.dlq];
  }
}

class AwsEventBridgePublisher {
  private readonly client = new EventBridgeClient({ region: env.awsRegion });

  async publish(event: FogModeEvent): Promise<void> {
    await this.client.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: env.eventBridgeBusName,
            Source: event.source,
            DetailType: event.detailType,
            Detail: JSON.stringify(event.detail),
          },
        ],
      }),
    );
  }
}

export const localEventBus = new LocalEventBridgeBus();
const awsPublisher = env.eventBusMode === 'aws' ? new AwsEventBridgePublisher() : null;

export async function publishFogModeEvent(event: FogModeEvent): Promise<void> {
  if (env.eventBusMode === 'aws' && awsPublisher) {
    await awsPublisher.publish(event);
  } else {
    await localEventBus.publish(event);
  }
}

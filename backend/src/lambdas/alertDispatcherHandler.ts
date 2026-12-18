import { JourneyAlertTriggeredDetail } from '../events/eventBus';
import { notificationService } from '../services/notification/notificationService';

/**
 * AWS Lambda Handler: AlertDispatcherLambda
 * Triggered by EventBridge `JourneyAlertTriggered`.
 */
export async function handler(event: { detail: JourneyAlertTriggeredDetail }): Promise<void> {
  await notificationService.dispatchAlert(event.detail.alert);
}

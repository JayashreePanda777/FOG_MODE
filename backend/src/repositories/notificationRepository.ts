import { dynamoStore, DynamoItem } from '../integrations/aws/dynamoClient';
import { AppNotification } from '../types/domain';

function stripKeys<T>(item: DynamoItem | null): T | null {
  if (!item) return null;
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g1s, GSI2PK: _g2, GSI2SK: _g2s, entityType: _e, ...rest } =
    item;
  return rest as unknown as T;
}

export const notificationRepository = {
  async save(notification: AppNotification): Promise<void> {
    const item: DynamoItem & AppNotification = {
      ...notification,
      PK: `USER#${notification.userId}`,
      SK: `NOTIF#${notification.createdAt}#${notification.notificationId}`,
      GSI1PK: `USER_NOTIF_BY_ID#${notification.notificationId}`,
      GSI1SK: `USER#${notification.userId}`,
      entityType: 'NOTIFICATION',
    };
    await dynamoStore.putItem(item);
  },

  async listByUser(userId: string, limit = 50): Promise<AppNotification[]> {
    const items = await dynamoStore.queryItems<DynamoItem & AppNotification>({
      pk: `USER#${userId}`,
      skPrefix: 'NOTIF#',
      scanIndexForward: false,
      limit,
    });
    return items.map((i) => stripKeys<AppNotification>(i)!);
  },

  async markRead(userId: string, notificationId: string): Promise<AppNotification | null> {
    const all = await dynamoStore.queryItems<DynamoItem & AppNotification>({
      pk: `USER#${userId}`,
      skPrefix: 'NOTIF#',
    });
    const match = all.find((n) => n.notificationId === notificationId);
    if (!match) return null;
    const updated = await dynamoStore.updateAttributes(match.PK, match.SK, { readStatus: true });
    return stripKeys<AppNotification>(updated);
  },

  async markAllRead(userId: string): Promise<number> {
    const all = await dynamoStore.queryItems<DynamoItem & AppNotification>({
      pk: `USER#${userId}`,
      skPrefix: 'NOTIF#',
    });
    let count = 0;
    for (const item of all) {
      if (!item.readStatus) {
        await dynamoStore.updateAttributes(item.PK, item.SK, { readStatus: true });
        count++;
      }
    }
    return count;
  },

  async acquireDedupLock(journeyId: string, eventKey: string, ttlSeconds = 1800): Promise<boolean> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    return dynamoStore.putItem(
      {
        PK: `JOURNEY#${journeyId}`,
        SK: `DEDUP#${eventKey}`,
        entityType: 'ALERT_DEDUP',
        createdAt: new Date().toISOString(),
        TTL: nowEpoch + ttlSeconds,
      },
      true,
    );
  },
};

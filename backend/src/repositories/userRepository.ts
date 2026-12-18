import { dynamoStore, DynamoItem } from '../integrations/aws/dynamoClient';
import { NotificationPreferences, OtpChallenge, User } from '../types/domain';

type UserDynamoItem = DynamoItem & User;
type OtpDynamoItem = DynamoItem & OtpChallenge;

function stripKeys<T>(item: DynamoItem | null): T | null {
  if (!item) return null;
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g1s, GSI2PK: _g2, GSI2SK: _g2s, entityType: _e, ...rest } =
    item;
  return rest as unknown as T;
}

export const defaultNotificationPrefs: NotificationPreferences = {
  inAppEnabled: true,
  smsEnabled: true,
  minRiskLevel: 'MODERATE',
  notifyOnPlatformChange: true,
  notifyOnDelayMinutes: 15,
};

export const userRepository = {
  async createUser(user: User): Promise<void> {
    const item: UserDynamoItem = {
      ...user,
      PK: `USER#${user.userId}`,
      SK: 'PROFILE',
      GSI1PK: `MOBILE#${user.e164Mobile}`,
      GSI1SK: 'USER',
      entityType: 'USER',
    };
    const inserted = await dynamoStore.putItem(item, true);
    if (!inserted) {
      throw new Error('User already exists');
    }
  },

  async findById(userId: string): Promise<User | null> {
    const item = await dynamoStore.getItem<UserDynamoItem>(`USER#${userId}`, 'PROFILE');
    return stripKeys<User>(item);
  },

  async findByMobile(e164Mobile: string): Promise<User | null> {
    const results = await dynamoStore.queryItems<UserDynamoItem>({
      pk: `MOBILE#${e164Mobile}`,
      indexName: 'GSI1',
      limit: 1,
    });
    return stripKeys<User>(results[0] ?? null);
  },

  async updateUser(userId: string, updates: Partial<User>): Promise<User | null> {
    const updated = await dynamoStore.updateAttributes(`USER#${userId}`, 'PROFILE', {
      ...updates,
      updatedAt: new Date().toISOString(),
    });
    return stripKeys<User>(updated);
  },

  async saveOtpChallenge(challenge: OtpChallenge): Promise<void> {
    const item: OtpDynamoItem = {
      ...challenge,
      PK: `OTP#${challenge.e164Mobile}`,
      SK: 'CHALLENGE',
      entityType: 'OTP_CHALLENGE',
    };
    await dynamoStore.putItem(item);
  },

  async getOtpChallenge(e164Mobile: string): Promise<OtpChallenge | null> {
    const item = await dynamoStore.getItem<OtpDynamoItem>(`OTP#${e164Mobile}`, 'CHALLENGE');
    return stripKeys<OtpChallenge>(item);
  },

  async deleteOtpChallenge(e164Mobile: string): Promise<void> {
    await dynamoStore.deleteItem(`OTP#${e164Mobile}`, 'CHALLENGE');
  },
};

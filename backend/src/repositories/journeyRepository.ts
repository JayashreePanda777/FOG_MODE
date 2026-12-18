import { dynamoStore, DynamoItem } from '../integrations/aws/dynamoClient';
import {
  AlternativeOption,
  Connection,
  Journey,
  JourneyAggregate,
  JourneyLeg,
  JourneyStatus,
  PassengerLocation,
  PredictionRecord,
} from '../types/domain';

function stripKeys<T>(item: DynamoItem | null): T | null {
  if (!item) return null;
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g1s, GSI2PK: _g2, GSI2SK: _g2s, entityType: _e, ...rest } =
    item;
  return rest as unknown as T;
}

const padSeq = (n: number) => String(n).padStart(3, '0');

export const journeyRepository = {
  async saveJourney(journey: Journey): Promise<void> {
    const item: DynamoItem & Journey = {
      ...journey,
      PK: `USER#${journey.userId}`,
      SK: `JOURNEY#${journey.journeyId}`,
      GSI1PK: `JOURNEY_STATUS#${journey.journeyStatus}`,
      GSI1SK: `${journey.journeyDate}#${journey.journeyId}`,
      GSI2PK: `JOURNEY#${journey.journeyId}`,
      GSI2SK: 'META',
      entityType: 'JOURNEY',
    };
    await dynamoStore.putItem(item);
  },

  async getJourneyById(journeyId: string): Promise<Journey | null> {
    const items = await dynamoStore.queryItems<DynamoItem & Journey>({
      pk: `JOURNEY#${journeyId}`,
      indexName: 'GSI2',
      limit: 1,
    });
    return stripKeys<Journey>(items[0] ?? null);
  },

  async listJourneysByUser(userId: string): Promise<Journey[]> {
    const items = await dynamoStore.queryItems<DynamoItem & Journey>({
      pk: `USER#${userId}`,
      skPrefix: 'JOURNEY#',
      scanIndexForward: false,
    });
    return items.map((i) => stripKeys<Journey>(i)!);
  },

  async listJourneysByStatus(status: JourneyStatus): Promise<Journey[]> {
    const items = await dynamoStore.queryItems<DynamoItem & Journey>({
      pk: `JOURNEY_STATUS#${status}`,
      indexName: 'GSI1',
    });
    return items.map((i) => stripKeys<Journey>(i)!);
  },

  async updateJourney(userId: string, journeyId: string, updates: Partial<Journey>): Promise<Journey | null> {
    const existing = await dynamoStore.getItem<DynamoItem & Journey>(`USER#${userId}`, `JOURNEY#${journeyId}`);
    if (!existing) return null;
    const nextStatus = updates.journeyStatus ?? existing.journeyStatus;
    const nextDate = updates.journeyDate ?? existing.journeyDate;
    const updated = await dynamoStore.updateAttributes(`USER#${userId}`, `JOURNEY#${journeyId}`, {
      ...updates,
      GSI1PK: `JOURNEY_STATUS#${nextStatus}`,
      GSI1SK: `${nextDate}#${journeyId}`,
      updatedAt: new Date().toISOString(),
    });
    return stripKeys<Journey>(updated);
  },

  async deleteJourney(userId: string, journeyId: string): Promise<void> {
    await dynamoStore.deleteItem(`USER#${userId}`, `JOURNEY#${journeyId}`);
    const related = await dynamoStore.queryItems<DynamoItem>({ pk: `JOURNEY#${journeyId}` });
    for (const item of related) {
      await dynamoStore.deleteItem(item.PK, item.SK);
    }
  },

  async saveLeg(leg: JourneyLeg): Promise<void> {
    const item: DynamoItem & JourneyLeg = {
      ...leg,
      PK: `JOURNEY#${leg.journeyId}`,
      SK: `LEG#${padSeq(leg.legSequence)}#${leg.legId}`,
      entityType: 'JOURNEY_LEG',
    };
    await dynamoStore.putItem(item);
  },

  async deleteLeg(journeyId: string, legSequence: number, legId: string): Promise<void> {
    await dynamoStore.deleteItem(`JOURNEY#${journeyId}`, `LEG#${padSeq(legSequence)}#${legId}`);
  },

  async saveConnection(connection: Connection): Promise<void> {
    const item: DynamoItem & Connection = {
      ...connection,
      PK: `JOURNEY#${connection.journeyId}`,
      SK: `CONN#${padSeq(connection.connectionSequence)}#${connection.connectionId}`,
      GSI2PK: `CONN#${connection.connectionId}`,
      GSI2SK: 'META',
      entityType: 'CONNECTION',
    };
    await dynamoStore.putItem(item);
  },

  async deleteConnectionsForJourney(journeyId: string): Promise<void> {
    const conns = await dynamoStore.queryItems<DynamoItem>({
      pk: `JOURNEY#${journeyId}`,
      skPrefix: 'CONN#',
    });
    for (const c of conns) {
      await dynamoStore.deleteItem(c.PK, c.SK);
    }
  },

  async getConnectionById(connectionId: string): Promise<Connection | null> {
    const items = await dynamoStore.queryItems<DynamoItem & Connection>({
      pk: `CONN#${connectionId}`,
      indexName: 'GSI2',
      limit: 1,
    });
    return stripKeys<Connection>(items[0] ?? null);
  },

  async savePrediction(prediction: PredictionRecord): Promise<void> {
    const item: DynamoItem & PredictionRecord = {
      ...prediction,
      PK: `JOURNEY#${prediction.journeyId}`,
      SK: `PRED#${prediction.connectionId}#${prediction.createdAt}`,
      entityType: 'PREDICTION',
    };
    await dynamoStore.putItem(item);
  },

  async saveAlternativesForConnection(
    journeyId: string,
    connectionId: string,
    alternatives: AlternativeOption[],
  ): Promise<void> {
    const existing = await dynamoStore.queryItems<DynamoItem>({
      pk: `JOURNEY#${journeyId}`,
      skPrefix: `ALT#${connectionId}#`,
    });
    for (const item of existing) {
      await dynamoStore.deleteItem(item.PK, item.SK);
    }
    for (const alt of alternatives) {
      const item: DynamoItem & AlternativeOption = {
        ...alt,
        PK: `JOURNEY#${journeyId}`,
        SK: `ALT#${connectionId}#${alt.alternativeId}`,
        entityType: 'ALTERNATIVE',
      };
      await dynamoStore.putItem(item);
    }
  },

  async saveLocation(location: PassengerLocation): Promise<void> {
    const item: DynamoItem & PassengerLocation = {
      ...location,
      PK: `JOURNEY#${location.journeyId}`,
      SK: `LOCATION#${location.userId}`,
      entityType: 'PASSENGER_LOCATION',
    };
    await dynamoStore.putItem(item);
  },

  async getLocation(journeyId: string, userId: string): Promise<PassengerLocation | null> {
    const item = await dynamoStore.getItem<DynamoItem & PassengerLocation>(
      `JOURNEY#${journeyId}`,
      `LOCATION#${userId}`,
    );
    return stripKeys<PassengerLocation>(item);
  },

  async getJourneyAggregate(journeyId: string): Promise<JourneyAggregate | null> {
    const journey = await this.getJourneyById(journeyId);
    if (!journey) return null;

    const items = await dynamoStore.queryItems<DynamoItem>({
      pk: `JOURNEY#${journeyId}`,
    });

    const legs: JourneyLeg[] = [];
    const connections: Connection[] = [];
    const predictions: PredictionRecord[] = [];
    const alternatives: AlternativeOption[] = [];
    let passengerLocation: PassengerLocation | undefined;

    for (const item of items) {
      if (item.SK.startsWith('LEG#')) {
        legs.push(stripKeys<JourneyLeg>(item)!);
      } else if (item.SK.startsWith('CONN#')) {
        connections.push(stripKeys<Connection>(item)!);
      } else if (item.SK.startsWith('PRED#')) {
        predictions.push(stripKeys<PredictionRecord>(item)!);
      } else if (item.SK.startsWith('ALT#')) {
        alternatives.push(stripKeys<AlternativeOption>(item)!);
      } else if (item.SK.startsWith('LOCATION#')) {
        passengerLocation = stripKeys<PassengerLocation>(item) ?? undefined;
      }
    }

    legs.sort((a, b) => a.legSequence - b.legSequence);
    connections.sort((a, b) => a.connectionSequence - b.connectionSequence);
    predictions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    alternatives.sort((a, b) => b.rankScore - a.rankScore);

    return {
      journey,
      legs,
      connections,
      predictions,
      alternatives,
      passengerLocation,
    };
  },
};

import { dynamoStore, DynamoItem } from '../integrations/aws/dynamoClient';
import { Station, TrainSchedule } from '../types/domain';

function stripKeys<T>(item: DynamoItem | null): T | null {
  if (!item) return null;
  const { PK: _pk, SK: _sk, GSI1PK: _g1, GSI1SK: _g1s, GSI2PK: _g2, GSI2SK: _g2s, entityType: _e, ...rest } =
    item;
  return rest as unknown as T;
}

export const trainCatalogRepository = {
  async saveStation(station: Station): Promise<void> {
    const item: DynamoItem & Station = {
      ...station,
      PK: `STATION#${station.stationCode.toUpperCase()}`,
      SK: 'META',
      GSI1PK: 'STATIONS',
      GSI1SK: `${station.stationName.toUpperCase()}#${station.stationCode.toUpperCase()}`,
      entityType: 'STATION',
    };
    await dynamoStore.putItem(item);
  },

  async getStation(stationCode: string): Promise<Station | null> {
    const item = await dynamoStore.getItem<DynamoItem & Station>(
      `STATION#${stationCode.toUpperCase()}`,
      'META',
    );
    return stripKeys<Station>(item);
  },

  async listStations(): Promise<Station[]> {
    const items = await dynamoStore.queryItems<DynamoItem & Station>({
      pk: 'STATIONS',
      indexName: 'GSI1',
    });
    return items.map((i) => stripKeys<Station>(i)!);
  },

  async saveTrainSchedule(train: TrainSchedule): Promise<void> {
    const item: DynamoItem & TrainSchedule = {
      ...train,
      PK: `TRAIN#${train.trainNumber}`,
      SK: 'SCHEDULE',
      GSI1PK: 'TRAINS',
      GSI1SK: `${train.trainName.toUpperCase()}#${train.trainNumber}`,
      entityType: 'TRAIN_SCHEDULE',
    };
    await dynamoStore.putItem(item);
  },

  async getTrainSchedule(trainNumber: string): Promise<TrainSchedule | null> {
    const item = await dynamoStore.getItem<DynamoItem & TrainSchedule>(
      `TRAIN#${trainNumber}`,
      'SCHEDULE',
    );
    return stripKeys<TrainSchedule>(item);
  },

  async listTrains(): Promise<TrainSchedule[]> {
    const items = await dynamoStore.queryItems<DynamoItem & TrainSchedule>({
      pk: 'TRAINS',
      indexName: 'GSI1',
    });
    return items.map((i) => stripKeys<TrainSchedule>(i)!);
  },
};

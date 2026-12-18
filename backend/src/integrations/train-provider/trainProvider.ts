import axios from 'axios';
import { env } from '../../config/env';
import { trainCatalogRepository } from '../../repositories/trainCatalogRepository';
import { Station, TrainRunningStatus, TrainSchedule } from '../../types/domain';
import { addMinutes } from '../../utils/geo';
import { isSupabaseConfigured } from '../supabase/supabaseClient';
import { supabaseTrainCatalog } from '../supabase/supabaseTrainCatalog';
import { SAMPLE_STATIONS, SAMPLE_TRAINS } from './sampleData';

export interface TrainStatusSnapshot {
  trainNumber: string;
  trainName: string;
  boardingDate: string;
  currentStationCode?: string;
  currentStationName?: string;
  delayMinutes: number;
  status: TrainRunningStatus;
  platform?: string;
  estimatedDeparture?: string;
  estimatedArrival?: string;
  dataSource: 'MOCK_PROVIDER' | 'EXTERNAL_RAIL_API';
  isLiveVerified: boolean;
  isStale: boolean;
  lastUpdatedAt: string;
  note?: string;
}

export interface TrainSimulationOverride {
  delayMinutes?: number;
  status?: TrainRunningStatus;
  platform?: string;
  isStale?: boolean;
  lastUpdatedAt?: string;
}

export interface ITrainDataProvider {
  getStation(stationCode: string): Promise<Station | null>;
  searchStations(query: string): Promise<Station[]>;
  getTrainSchedule(trainNumber: string): Promise<TrainSchedule | null>;
  searchTrains(query: string): Promise<TrainSchedule[]>;
  getTrainRunningStatus(params: {
    trainNumber: string;
    boardingDate: string;
    scheduledDeparture: string;
    scheduledArrival: string;
    defaultPlatform?: string;
  }): Promise<TrainStatusSnapshot>;
  findAlternativeTrainsBetween(params: {
    originStationCode: string;
    destinationStationCode: string;
    earliestDepartureIso: string;
  }): Promise<
    Array<{
      trainNumber: string;
      trainName: string;
      departureStationCode: string;
      destinationStationCode: string;
      scheduledDeparture: string;
      scheduledArrival: string;
      platform?: string;
      dataSource: string;
      isMockData: boolean;
    }>
  >;
}

/**
 * In-memory simulation overrides ONLY used in development/test when explicitly
 * triggered via dev simulation controls (e.g., to test delay, platform change, or stale data).
 */
const devSimulationOverrides = new Map<string, TrainSimulationOverride>();

export function setDevTrainSimulation(
  trainNumber: string,
  boardingDate: string,
  override: TrainSimulationOverride | null,
): void {
  const key = `${trainNumber}#${boardingDate}`;
  if (!override) {
    devSimulationOverrides.delete(key);
  } else {
    devSimulationOverrides.set(key, override);
  }
}

export function clearAllDevTrainSimulations(): void {
  devSimulationOverrides.clear();
}

export async function ensureCatalogSeeded(): Promise<void> {
  const existingStations = await trainCatalogRepository.listStations();
  const existingCodes = new Set(existingStations.map((s) => s.stationCode.toUpperCase()));
  for (const st of SAMPLE_STATIONS) {
    if (!existingCodes.has(st.stationCode.toUpperCase())) {
      await trainCatalogRepository.saveStation(st);
    }
  }
  const existingTrains = await trainCatalogRepository.listTrains();
  if (existingTrains.length === 0) {
    for (const tr of SAMPLE_TRAINS) {
      await trainCatalogRepository.saveTrainSchedule(tr);
    }
  }
}

class MockTrainDataProvider implements ITrainDataProvider {
  async getStation(stationCode: string): Promise<Station | null> {
    await ensureCatalogSeeded();
    return (
      (await trainCatalogRepository.getStation(stationCode)) ||
      SAMPLE_STATIONS.find((s) => s.stationCode.toUpperCase() === stationCode.toUpperCase()) ||
      null
    );
  }

  async searchStations(query: string): Promise<Station[]> {
    await ensureCatalogSeeded();
    const localStations = await trainCatalogRepository.listStations();
    const q = query.trim().toLowerCase();
    const filteredLocal = !q
      ? localStations.slice(0, 100)
      : localStations.filter(
          (s) =>
            s.stationCode.toLowerCase().includes(q) ||
            s.stationName.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q),
        );

    if (isSupabaseConfigured()) {
      const supaStations = await supabaseTrainCatalog.searchStations(query);
      if (supaStations.length > 0) {
        const merged = new Map<string, Station>();
        for (const s of filteredLocal) merged.set(s.stationCode.toUpperCase(), s);
        for (const s of supaStations) {
          if (!merged.has(s.stationCode.toUpperCase())) {
            merged.set(s.stationCode.toUpperCase(), s);
          }
        }
        return Array.from(merged.values()).slice(0, 30);
      }
    }

    return filteredLocal;
  }

  async getTrainSchedule(trainNumber: string): Promise<TrainSchedule | null> {
    if (isSupabaseConfigured()) {
      const supaTrain = await supabaseTrainCatalog.getTrainSchedule(trainNumber);
      if (supaTrain) return supaTrain;
    }

    await ensureCatalogSeeded();
    return (
      (await trainCatalogRepository.getTrainSchedule(trainNumber)) ||
      SAMPLE_TRAINS.find((t) => t.trainNumber === trainNumber) ||
      null
    );
  }

  async searchTrains(query: string): Promise<TrainSchedule[]> {
    if (isSupabaseConfigured()) {
      const supaTrains = await supabaseTrainCatalog.searchTrains(query);
      if (supaTrains.length > 0) return supaTrains;
    }

    await ensureCatalogSeeded();
    const trains = await trainCatalogRepository.listTrains();
    const q = query.trim().toLowerCase();
    if (!q) return trains;
    return trains.filter(
      (t) =>
        t.trainNumber.toLowerCase().includes(q) ||
        t.trainName.toLowerCase().includes(q) ||
        t.stationSequence.some(
          (st) =>
            st.stationCode.toLowerCase().includes(q) ||
            st.stationName.toLowerCase().includes(q),
        ),
    );
  }

  async getTrainRunningStatus(params: {
    trainNumber: string;
    boardingDate: string;
    scheduledDeparture: string;
    scheduledArrival: string;
    defaultPlatform?: string;
  }): Promise<TrainStatusSnapshot> {
    const schedule = await this.getTrainSchedule(params.trainNumber);
    const sim = devSimulationOverrides.get(`${params.trainNumber}#${params.boardingDate}`);

    const delayMinutes = sim?.delayMinutes ?? 0;
    const isStale = sim?.isStale ?? false;
    const status: TrainRunningStatus =
      sim?.status ??
      (isStale
        ? 'STALE'
        : delayMinutes > 5
          ? 'DELAYED'
          : delayMinutes < -2
            ? 'EARLY'
            : 'ON_TIME');

    const lastUpdatedAt =
      sim?.lastUpdatedAt ??
      (isStale ? new Date(Date.now() - 45 * 60000).toISOString() : new Date().toISOString());

    const estimatedDeparture =
      status === 'CANCELLED' || isStale
        ? undefined
        : addMinutes(params.scheduledDeparture, delayMinutes);
    const estimatedArrival =
      status === 'CANCELLED' || isStale
        ? undefined
        : addMinutes(params.scheduledArrival, delayMinutes);

    return {
      trainNumber: params.trainNumber,
      trainName: schedule?.trainName || `Train ${params.trainNumber} (Mock)`,
      boardingDate: params.boardingDate,
      currentStationCode: schedule?.stationSequence[1]?.stationCode,
      currentStationName: schedule?.stationSequence[1]?.stationName,
      delayMinutes,
      status,
      platform: sim?.platform ?? params.defaultPlatform ?? schedule?.stationSequence[0]?.platform,
      estimatedDeparture,
      estimatedArrival,
      dataSource: 'MOCK_PROVIDER',
      isLiveVerified: false,
      isStale,
      lastUpdatedAt,
      note: isStale
        ? 'Mock feed simulated as stale (>30m since last telemetry update).'
        : 'Simulated development train feed. Not verified live railway telemetry.',
    };
  }

  async findAlternativeTrainsBetween(params: {
    originStationCode: string;
    destinationStationCode: string;
    earliestDepartureIso: string;
  }) {
    await ensureCatalogSeeded();
    const localTrains = await trainCatalogRepository.listTrains();
    const supaTrains = isSupabaseConfigured()
      ? await supabaseTrainCatalog.findTrainsBetweenStations({
          originStationCode: params.originStationCode,
          destinationStationCode: params.destinationStationCode,
        })
      : [];

    const combinedByNum = new Map<string, TrainSchedule>();
    for (const t of supaTrains) combinedByNum.set(t.trainNumber, t);
    for (const t of localTrains) {
      if (!combinedByNum.has(t.trainNumber)) combinedByNum.set(t.trainNumber, t);
    }

    const trains = Array.from(combinedByNum.values());
    const baseDate = params.earliestDepartureIso.slice(0, 10);
    const matches: Array<{
      trainNumber: string;
      trainName: string;
      departureStationCode: string;
      destinationStationCode: string;
      scheduledDeparture: string;
      scheduledArrival: string;
      platform?: string;
      dataSource: string;
      isMockData: boolean;
    }> = [];

    for (const train of trains) {
      const originIdx = train.stationSequence.findIndex(
        (s) => s.stationCode.toUpperCase() === params.originStationCode.toUpperCase(),
      );
      const destIdx = train.stationSequence.findIndex(
        (s) => s.stationCode.toUpperCase() === params.destinationStationCode.toUpperCase(),
      );
      if (originIdx >= 0 && destIdx > originIdx) {
        const originStop = train.stationSequence[originIdx];
        const destStop = train.stationSequence[destIdx];
        if (!originStop.scheduledDeparture || !destStop.scheduledArrival) continue;

        const depIso = `${baseDate}T${originStop.scheduledDeparture}:00.000Z`;
        const arrDate = new Date(new Date(`${baseDate}T00:00:00.000Z`).getTime() + (destStop.dayOffset - originStop.dayOffset) * 86400000)
          .toISOString()
          .slice(0, 10);
        const arrIso = `${arrDate}T${destStop.scheduledArrival}:00.000Z`;

        if (new Date(depIso).getTime() >= new Date(params.earliestDepartureIso).getTime() - 15 * 60000) {
          matches.push({
            trainNumber: train.trainNumber,
            trainName: train.trainName,
            departureStationCode: originStop.stationCode,
            destinationStationCode: destStop.stationCode,
            scheduledDeparture: depIso,
            scheduledArrival: arrIso,
            platform: originStop.platform,
            dataSource: 'MOCK_PROVIDER',
            isMockData: true,
          });
        }
      }
    }

    return matches;
  }
}

class ExternalTrainDataProvider extends MockTrainDataProvider {
  override async getTrainRunningStatus(params: {
    trainNumber: string;
    boardingDate: string;
    scheduledDeparture: string;
    scheduledArrival: string;
    defaultPlatform?: string;
  }): Promise<TrainStatusSnapshot> {
    if (!env.trainApiBaseUrl) {
      const fallback = await super.getTrainRunningStatus(params);
      return {
        ...fallback,
        status: 'UNKNOWN',
        isStale: true,
        note: 'External train API URL not configured; returning UNKNOWN without fabricating live data.',
      };
    }

    try {
      const res = await axios.get(`${env.trainApiBaseUrl}/trains/${params.trainNumber}/status`, {
        params: { date: params.boardingDate },
        headers: env.trainApiKey ? { 'x-api-key': env.trainApiKey } : undefined,
        timeout: 6000,
      });
      const d = res.data;
      return {
        trainNumber: params.trainNumber,
        trainName: d.trainName || `Train ${params.trainNumber}`,
        boardingDate: params.boardingDate,
        currentStationCode: d.currentStationCode,
        currentStationName: d.currentStationName,
        delayMinutes: Number(d.delayMinutes ?? 0),
        status: d.status || 'UNKNOWN',
        platform: d.platform ?? params.defaultPlatform,
        estimatedDeparture: d.estimatedDeparture,
        estimatedArrival: d.estimatedArrival,
        dataSource: 'EXTERNAL_RAIL_API',
        isLiveVerified: true,
        isStale: false,
        lastUpdatedAt: d.lastUpdatedAt || new Date().toISOString(),
      };
    } catch {
      return {
        trainNumber: params.trainNumber,
        trainName: `Train ${params.trainNumber}`,
        boardingDate: params.boardingDate,
        delayMinutes: 0,
        status: 'UNKNOWN',
        platform: params.defaultPlatform,
        dataSource: 'EXTERNAL_RAIL_API',
        isLiveVerified: false,
        isStale: true,
        lastUpdatedAt: new Date(0).toISOString(),
        note: 'External train provider unreachable; status marked UNKNOWN rather than fabricating live status.',
      };
    }
  }
}

export const trainProvider: ITrainDataProvider =
  env.trainProviderMode === 'external'
    ? new ExternalTrainDataProvider()
    : new MockTrainDataProvider();

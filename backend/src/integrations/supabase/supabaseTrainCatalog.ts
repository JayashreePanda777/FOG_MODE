import { env } from '../../config/env';
import { Station, TrainSchedule, TrainStop } from '../../types/domain';
import { logger } from '../../utils/logger';
import { SAMPLE_STATIONS } from '../train-provider/sampleData';
import { getSupabaseClient } from './supabaseClient';

export interface SupabaseTrainRow {
  'Train No': string;
  'Train Name': string | null;
  SEQ: string | null;
  'Station Code': string | null;
  'Station Name': string | null;
  'Arrival time': string | null;
  'Departure Time': string | null;
  Distance: string | null;
  'Source Station': string | null;
  'Source Station Name': string | null;
  'Destination Station': string | null;
  'Destination Station Name': string | null;
}

const SELECT_COLUMNS = [
  '"Train No"',
  '"Train Name"',
  '"SEQ"',
  '"Station Code"',
  '"Station Name"',
  '"Arrival time"',
  '"Departure Time"',
  '"Distance"',
  '"Source Station"',
  '"Source Station Name"',
  '"Destination Station"',
  '"Destination Station Name"',
].join(',');

const knownCoordsByCode = new Map(
  SAMPLE_STATIONS.map((s) => [s.stationCode.toUpperCase(), s]),
);

function normalizeTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(starts|ends|--|n\/a|null)$/i.test(trimmed)) return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (!match) return null;
  const hh = match[1].padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}`;
}

function toMinutes(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function buildScheduleFromRows(rows: SupabaseTrainRow[]): TrainSchedule | null {
  if (!rows || rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => Number(a.SEQ ?? 0) - Number(b.SEQ ?? 0));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  let dayOffset = 0;
  let prevMin: number | null = null;

  const stationSequence: TrainStop[] = sorted.map((r, idx) => {
    const arr = idx === 0 ? null : normalizeTime(r['Arrival time']);
    const dep = idx === sorted.length - 1 ? null : normalizeTime(r['Departure Time']);
    const currentMin = toMinutes(arr ?? dep);
    if (prevMin !== null && currentMin !== null && currentMin < prevMin) {
      dayOffset += 1;
    }
    if (currentMin !== null) {
      prevMin = currentMin;
    }

    const code = (r['Station Code'] || '').trim().toUpperCase();
    const name = (r['Station Name'] || code).trim();
    const distanceNum = Number(String(r.Distance ?? '0').replace(/[^\d.]/g, '')) || 0;

    return {
      stationCode: code,
      stationName: name,
      dayOffset,
      scheduledArrival: arr,
      scheduledDeparture: dep,
      distanceKm: distanceNum,
    };
  });

  const sourceCode = (first['Source Station'] || stationSequence[0]?.stationCode || '').trim().toUpperCase();
  const destCode = (
    first['Destination Station'] ||
    last['Station Code'] ||
    stationSequence[stationSequence.length - 1]?.stationCode ||
    ''
  )
    .trim()
    .toUpperCase();

  return {
    trainNumber: first['Train No'].trim(),
    trainName: (first['Train Name'] || `Train ${first['Train No']}`).trim(),
    sourceStation: sourceCode,
    destinationStation: destCode,
    stationSequence,
    dataSource: 'SUPABASE_CATALOG',
    isLiveVerified: false,
    lastUpdated: new Date().toISOString(),
  };
}

async function queryTableWithFallback<T>(
  runner: (tableName: string) => Promise<{ data: T[] | null; error: { code?: string; message?: string } | null }>,
): Promise<T[] | null> {
  const tables = [env.supabaseTrainTable, env.supabaseFallbackTrainTable].filter(
    (t, idx, arr) => Boolean(t) && arr.indexOf(t) === idx,
  );

  for (const table of tables) {
    const { data, error } = await runner(table);
    if (error) {
      logger.warn('Supabase train catalog query failed', {
        table,
        code: error.code,
        message: error.message,
      });
      continue;
    }
    if (data && data.length > 0) {
      return data;
    }
  }
  return null;
}

export const supabaseTrainCatalog = {
  async getTrainSchedule(trainNumber: string): Promise<TrainSchedule | null> {
    const client = getSupabaseClient();
    if (!client) return null;

    const cleanNum = trainNumber.trim();
    const rows = await queryTableWithFallback<SupabaseTrainRow>(async (table) => {
      const res = await client
        .from(table)
        .select(SELECT_COLUMNS)
        .eq('Train No', cleanNum);
      return { data: res.data as SupabaseTrainRow[] | null, error: res.error };
    });

    return rows ? buildScheduleFromRows(rows) : null;
  },

  async searchTrains(query: string): Promise<TrainSchedule[]> {
    const client = getSupabaseClient();
    if (!client) return [];

    const q = query.trim();

    // 1. Find distinct matching train numbers via SEQ = '1' (1 row per train)
    const seedRows = await queryTableWithFallback<Pick<SupabaseTrainRow, 'Train No'>>(
      async (table) => {
        let builder = client
          .from(table)
          .select('"Train No"')
          .eq('SEQ', '1');
        if (q) {
          const pattern = `%${q}%`;
          builder = builder.or(`"Train No".ilike.${pattern},"Train Name".ilike.${pattern}`);
        }
        const res = await builder.limit(15);
        return {
          data: res.data as Array<Pick<SupabaseTrainRow, 'Train No'>> | null,
          error: res.error,
        };
      },
    );

    const trainNoSet = new Set<string>(
      (seedRows ?? []).map((r) => r['Train No']?.trim()).filter(Boolean) as string[],
    );

    // 2. If few matches by train number/name, also search by station code/name
    if (q && trainNoSet.size < 8) {
      const stationMatches = await queryTableWithFallback<Pick<SupabaseTrainRow, 'Train No'>>(
        async (table) => {
          const pattern = `%${q}%`;
          const res = await client
            .from(table)
            .select('"Train No"')
            .or(`"Station Code".ilike.${pattern},"Station Name".ilike.${pattern}`)
            .limit(100);
          return {
            data: res.data as Array<Pick<SupabaseTrainRow, 'Train No'>> | null,
            error: res.error,
          };
        },
      );
      for (const r of stationMatches ?? []) {
        const num = r['Train No']?.trim();
        if (num) trainNoSet.add(num);
        if (trainNoSet.size >= 15) break;
      }
    }

    const matchedTrainNos = Array.from(trainNoSet).slice(0, 15);
    if (matchedTrainNos.length === 0) return [];

    // 3. Hydrate all stops for matched trains in one query
    const allStops = await queryTableWithFallback<SupabaseTrainRow>(async (table) => {
      const res = await client
        .from(table)
        .select(SELECT_COLUMNS)
        .in('Train No', matchedTrainNos);
      return { data: res.data as SupabaseTrainRow[] | null, error: res.error };
    });

    if (!allStops) return [];

    const byTrain = new Map<string, SupabaseTrainRow[]>();
    for (const r of allStops) {
      const num = r['Train No']?.trim();
      if (!num) continue;
      const list = byTrain.get(num) ?? [];
      list.push(r);
      byTrain.set(num, list);
    }

    const schedules: TrainSchedule[] = [];
    for (const num of matchedTrainNos) {
      const trainRows = byTrain.get(num);
      if (!trainRows) continue;
      const built = buildScheduleFromRows(trainRows);
      if (built) schedules.push(built);
    }

    return schedules;
  },

  async searchStations(query: string): Promise<Station[]> {
    const client = getSupabaseClient();
    if (!client) return [];

    const q = query.trim();
    const rows = await queryTableWithFallback<
      Pick<SupabaseTrainRow, 'Station Code' | 'Station Name'>
    >(async (table) => {
      let builder = client.from(table).select('"Station Code","Station Name"');
      if (q) {
        const pattern = `%${q}%`;
        builder = builder.or(`"Station Code".ilike.${pattern},"Station Name".ilike.${pattern}`);
      }
      const res = await builder.limit(200);
      return {
        data: res.data as Array<Pick<SupabaseTrainRow, 'Station Code' | 'Station Name'>> | null,
        error: res.error,
      };
    });

    if (!rows) return [];

    const seen = new Map<string, Station>();
    for (const r of rows) {
      const code = (r['Station Code'] || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      const known = knownCoordsByCode.get(code);
      seen.set(code, {
        stationCode: code,
        stationName: (r['Station Name'] || known?.stationName || code).trim(),
        city: known?.city || '',
        state: known?.state || '',
        latitude: known?.latitude ?? 0,
        longitude: known?.longitude ?? 0,
        platforms: known?.platforms ?? 4,
      });
      if (seen.size >= 30) break;
    }

    return Array.from(seen.values());
  },

  async findTrainsBetweenStations(params: {
    originStationCode: string;
    destinationStationCode: string;
  }): Promise<TrainSchedule[]> {
    const client = getSupabaseClient();
    if (!client) return [];

    const origin = params.originStationCode.trim().toUpperCase();
    const dest = params.destinationStationCode.trim().toUpperCase();

    const originRows = await queryTableWithFallback<Pick<SupabaseTrainRow, 'Train No' | 'SEQ'>>(
      async (table) => {
        const res = await client
          .from(table)
          .select('"Train No","SEQ"')
          .ilike('Station Code', origin)
          .limit(100);
        return {
          data: res.data as Array<Pick<SupabaseTrainRow, 'Train No' | 'SEQ'>> | null,
          error: res.error,
        };
      },
    );

    if (!originRows || originRows.length === 0) return [];

    const originSeqByTrain = new Map<string, number>();
    for (const r of originRows) {
      originSeqByTrain.set(r['Train No'].trim(), Number(r.SEQ ?? 0));
    }

    const trainNos = Array.from(originSeqByTrain.keys());
    const destRows = await queryTableWithFallback<Pick<SupabaseTrainRow, 'Train No' | 'SEQ'>>(
      async (table) => {
        const res = await client
          .from(table)
          .select('"Train No","SEQ"')
          .in('Train No', trainNos)
          .ilike('Station Code', dest);
        return {
          data: res.data as Array<Pick<SupabaseTrainRow, 'Train No' | 'SEQ'>> | null,
          error: res.error,
        };
      },
    );

    if (!destRows || destRows.length === 0) return [];

    const matchingTrainNos = destRows
      .filter((r) => {
        const oSeq = originSeqByTrain.get(r['Train No'].trim());
        return oSeq !== undefined && Number(r.SEQ ?? 0) > oSeq;
      })
      .map((r) => r['Train No'].trim())
      .slice(0, 10);

    const schedules: TrainSchedule[] = [];
    for (const num of matchingTrainNos) {
      const sch = await this.getTrainSchedule(num);
      if (sch) schedules.push(sch);
    }
    return schedules;
  },
};

import axios from 'axios';
import { env } from '../../config/env';
import { AlternativeRouteStep } from '../../types/domain';
import { estimateRoadMinutes, haversineDistanceKm } from '../../utils/geo';

export interface RouteEstimateResult {
  distanceKm: number;
  durationMinutes: number;
  mode: 'DRIVING' | 'TRANSIT';
  polylinePoints: Array<{ lat: number; lng: number }>;
  steps: AlternativeRouteStep[];
  provider: 'GOOGLE_MAPS_API' | 'MOCK_HAVERSINE_ESTIMATE';
  isMockData: boolean;
}

export const googleMapsProvider = {
  async getRouteEstimate(params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    mode: 'DRIVING' | 'TRANSIT';
  }): Promise<RouteEstimateResult> {
    if (env.googleMapsApiKey) {
      try {
        const res = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
          params: {
            origin: `${params.originLat},${params.originLng}`,
            destination: `${params.destLat},${params.destLng}`,
            mode: params.mode.toLowerCase(),
            key: env.googleMapsApiKey,
          },
          timeout: 6000,
        });
        const route = res.data?.routes?.[0];
        const leg = route?.legs?.[0];
        if (leg) {
          const distanceKm = Number(((leg.distance?.value ?? 0) / 1000).toFixed(2));
          const durationMinutes = Math.max(1, Math.round((leg.duration?.value ?? 0) / 60));
          const steps: AlternativeRouteStep[] = (leg.steps || []).slice(0, 6).map((s: Record<string, unknown>) => ({
            instruction: String(s.html_instructions || '').replace(/<[^>]+>/g, ''),
            mode: String(s.travel_mode || params.mode),
            durationMinutes: Math.max(
              1,
              Math.round((((s.duration as { value?: number })?.value ?? 60) as number) / 60),
            ),
            distanceKm: Number(
              ((((s.distance as { value?: number })?.value ?? 0) as number) / 1000).toFixed(2),
            ),
          }));
          return {
            distanceKm,
            durationMinutes,
            mode: params.mode,
            polylinePoints: [
              { lat: params.originLat, lng: params.originLng },
              { lat: params.destLat, lng: params.destLng },
            ],
            steps,
            provider: 'GOOGLE_MAPS_API',
            isMockData: false,
          };
        }
      } catch {
        // Fall through to deterministic estimate on transient API error
      }
    }

    const straightKm = haversineDistanceKm(
      params.originLat,
      params.originLng,
      params.destLat,
      params.destLng,
    );
    const roadDistanceKm = Number((straightKm * 1.25).toFixed(2));
    const speedKmh = params.mode === 'DRIVING' ? 48 : 34;
    const durationMinutes = estimateRoadMinutes(straightKm, speedKmh);

    const midLat = Number(((params.originLat + params.destLat) / 2).toFixed(4));
    const midLng = Number(((params.originLng + params.destLng) / 2).toFixed(4));

    return {
      distanceKm: roadDistanceKm,
      durationMinutes,
      mode: params.mode,
      polylinePoints: [
        { lat: params.originLat, lng: params.originLng },
        { lat: midLat, lng: midLng },
        { lat: params.destLat, lng: params.destLng },
      ],
      steps: [
        {
          instruction:
            params.mode === 'DRIVING'
              ? `Direct road transfer via highway corridor (~${roadDistanceKm} km)`
              : `Regional bus / metro transit transfer (~${roadDistanceKm} km)`,
          mode: params.mode,
          durationMinutes,
          distanceKm: roadDistanceKm,
        },
      ],
      provider: 'MOCK_HAVERSINE_ESTIMATE',
      isMockData: true,
    };
  },
};

import { googleMapsProvider } from '../../integrations/google-maps/googleMapsProvider';
import { trainProvider } from '../../integrations/train-provider/trainProvider';
import { journeyRepository } from '../../repositories/journeyRepository';
import { PassengerLocation } from '../../types/domain';
import { badRequest } from '../../utils/errors';
import { haversineDistanceKm } from '../../utils/geo';
import { journeyService } from '../journey/journeyService';

export const locationService = {
  async updatePassengerLocation(
    userId: string,
    input: {
      journeyId: string;
      latitude: number;
      longitude: number;
      accuracyMeters?: number;
      source: 'BROWSER_GPS' | 'MANUAL_FALLBACK';
      targetLegId?: string;
    },
  ): Promise<PassengerLocation> {
    if (input.latitude < -90 || input.latitude > 90 || input.longitude < -180 || input.longitude > 180) {
      throw badRequest('Invalid geographic coordinates', 'INVALID_COORDINATES');
    }

    const agg = await journeyService.getUserJourney(userId, input.journeyId);
    const targetLeg =
      (input.targetLegId && agg.legs.find((l) => l.legId === input.targetLegId)) ||
      agg.legs.find((l) => l.trainStatus !== 'ARRIVED') ||
      agg.legs[0];

    const destStation = await trainProvider.getStation(targetLeg.destinationStationCode);
    const destLat = destStation?.latitude ?? input.latitude;
    const destLng = destStation?.longitude ?? input.longitude;

    const route = await googleMapsProvider.getRouteEstimate({
      originLat: input.latitude,
      originLng: input.longitude,
      destLat,
      destLng,
      mode: 'DRIVING',
    });

    const straightKm = haversineDistanceKm(input.latitude, input.longitude, destLat, destLng);
    const nowEpoch = Math.floor(Date.now() / 1000);

    const record: PassengerLocation = {
      journeyId: input.journeyId,
      userId,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      source: input.source,
      destinationStationCode: targetLeg.destinationStationCode,
      remainingDistanceKm: destStation ? route.distanceKm || straightKm : 0,
      estimatedRoadMinutes: destStation ? route.durationMinutes : 0,
      updatedAt: new Date().toISOString(),
      TTL: nowEpoch + 86400,
    };

    await journeyRepository.saveLocation(record);
    return record;
  },

  async getPassengerLocation(userId: string, journeyId: string): Promise<PassengerLocation | null> {
    await journeyService.getUserJourney(userId, journeyId);
    return journeyRepository.getLocation(journeyId, userId);
  },
};

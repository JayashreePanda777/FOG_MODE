import { z } from 'zod';

export const SendOtpSchema = z.object({
  countryCode: z.string().default('+91'),
  mobileNumber: z.string().min(7).max(15),
  purpose: z.enum(['LOGIN', 'REGISTER']).optional(),
});

export const VerifyOtpSchema = z.object({
  countryCode: z.string().default('+91'),
  mobileNumber: z.string().min(7).max(15),
  otpCode: z.string().length(6),
});

export const RegisterSchema = z.object({
  fullName: z.string().min(2).max(80),
  countryCode: z.string().default('+91'),
  mobileNumber: z.string().min(7).max(15),
  otpCode: z.string().length(6),
});

export const UpdateProfileSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  notificationPreferences: z
    .object({
      inAppEnabled: z.boolean().optional(),
      smsEnabled: z.boolean().optional(),
      minRiskLevel: z.enum(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']).optional(),
      notifyOnPlatformChange: z.boolean().optional(),
      notifyOnDelayMinutes: z.number().min(0).max(240).optional(),
    })
    .optional(),
});

export const LegInputSchema = z.object({
  trainNumber: z.string().min(2).max(10),
  trainName: z.string().min(2).max(120),
  boardingStationCode: z.string().min(2).max(10),
  boardingStationName: z.string().min(2).max(120),
  destinationStationCode: z.string().min(2).max(10),
  destinationStationName: z.string().min(2).max(120),
  boardingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledDeparture: z.string(),
  scheduledArrival: z.string(),
  platform: z.string().max(10).optional(),
  pnr: z.string().max(20).optional(),
  bookingStatus: z.enum(['CONFIRMED', 'RAC', 'WAITLISTED', 'NOT_BOOKED']).optional(),
  initialDelayMinutes: z.number().min(0).max(720).optional(),
  distanceKm: z.number().nonnegative().optional(),
});

export const CreateJourneySchema = z.object({
  title: z.string().max(120).optional(),
  journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activateImmediately: z.boolean().optional().default(true),
  allowDifferentStationTransfer: z.boolean().optional().default(false),
  allowSingleLeg: z.boolean().optional().default(false),
  legs: z.array(LegInputSchema).min(1),
  connectionOverrides: z
    .array(
      z.object({
        minimumRequiredTransferMinutes: z.number().min(5).max(360).optional(),
        requiresStationChange: z.boolean().optional(),
        requiresPlatformChange: z.boolean().optional(),
      }),
    )
    .optional(),
});

export const ValidateConnectionsSchema = z.object({
  allowDifferentStationTransfer: z.boolean().optional().default(false),
  legs: z
    .array(
      z.object({
        trainNumber: z.string().min(1),
        boardingStationCode: z.string().min(1),
        boardingStationName: z.string().min(1),
        destinationStationCode: z.string().min(1),
        destinationStationName: z.string().min(1),
        scheduledDeparture: z.string(),
        scheduledArrival: z.string(),
        delayMinutes: z.number().optional().default(0),
      }),
    )
    .min(1),
});

export const UpdateJourneySchema = z.object({
  title: z.string().min(2).max(120).optional(),
  journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  journeyStatus: z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
});

export const LocationUpdateSchema = z.object({
  journeyId: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().optional(),
  source: z.enum(['BROWSER_GPS', 'MANUAL_FALLBACK']).default('BROWSER_GPS'),
  targetLegId: z.string().optional(),
});

export const SimulateTrainSchema = z.object({
  trainNumber: z.string().min(2),
  boardingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  clear: z.boolean().optional(),
  delayMinutes: z.number().min(-60).max(720).optional(),
  status: z.enum(['ON_TIME', 'DELAYED', 'EARLY', 'ARRIVED', 'CANCELLED', 'STALE', 'UNKNOWN']).optional(),
  platform: z.string().max(10).optional(),
  isStale: z.boolean().optional(),
});

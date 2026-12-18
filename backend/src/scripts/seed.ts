import { ensureCatalogSeeded } from '../integrations/train-provider/trainProvider';
import { userRepository, defaultNotificationPrefs } from '../repositories/userRepository';
import { journeyService } from '../services/journey/journeyService';
import { monitoringService } from '../services/monitoring/monitoringService';
import { initializeEventDrivenPipeline } from '../services/monitoring/monitoringService';
import { v4 as uuidv4 } from 'uuid';

async function seed() {
  initializeEventDrivenPipeline();
  await ensureCatalogSeeded();

  const demoMobile = '+919876543210';
  let user = await userRepository.findByMobile(demoMobile);
  if (!user) {
    const now = new Date().toISOString();
    user = {
      userId: uuidv4(),
      fullName: 'Aarav Sharma',
      mobileNumber: '9876543210',
      countryCode: '+91',
      e164Mobile: demoMobile,
      accountStatus: 'ACTIVE',
      notificationPreferences: { ...defaultNotificationPrefs },
      createdAt: now,
      updatedAt: now,
    };
    await userRepository.createUser(user);
  }

  const withDemoJourney = process.argv.includes('--with-demo-journey');
  const existingJourneys = await journeyService.listUserJourneys(user.userId);
  if (withDemoJourney && existingJourneys.length === 0) {
    const today = new Date().toISOString().slice(0, 10);
    const created = await journeyService.createJourney(user.userId, {
      title: 'Chennai → Vijayawada → Visakhapatnam (Demo)',
      journeyDate: today,
      activateImmediately: true,
      legs: [
        {
          trainNumber: '12621',
          trainName: 'Tamil Nadu Express (Mock Sample)',
          boardingStationCode: 'MAS',
          boardingStationName: 'MGR Chennai Central',
          destinationStationCode: 'BZA',
          destinationStationName: 'Vijayawada Junction',
          boardingDate: today,
          scheduledDeparture: `${today}T04:00:00.000Z`,
          scheduledArrival: `${today}T10:30:00.000Z`,
          platform: '4',
          pnr: '4218903412',
          bookingStatus: 'CONFIRMED',
        },
        {
          trainNumber: '12728',
          trainName: 'Godavari Express (Mock Sample)',
          boardingStationCode: 'BZA',
          boardingStationName: 'Vijayawada Junction',
          destinationStationCode: 'VSKP',
          destinationStationName: 'Visakhapatnam Junction',
          boardingDate: today,
          scheduledDeparture: `${today}T11:35:00.000Z`,
          scheduledArrival: `${today}T17:15:00.000Z`,
          platform: '3',
          pnr: '4512098711',
          bookingStatus: 'CONFIRMED',
        },
      ],
    });
    await monitoringService.simulateTrainCondition(user.userId, created.journey.journeyId, {
      trainNumber: '12621',
      boardingDate: today,
      override: {
        delayMinutes: 55,
        status: 'DELAYED',
      },
    });
    console.log('Seeded demo user (+91 9876543210) and sample high-risk journey:', created.journey.journeyId);
  } else {
    console.log('Seed already present for demo user (+91 9876543210).');
  }
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

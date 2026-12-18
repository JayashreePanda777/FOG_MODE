import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env';
import { checkSupabaseHealth } from './integrations/supabase/supabaseClient';
import { errorHandler } from './middleware/errorHandler';
import { alternativeRouter } from './routes/alternativeRoutes';
import { authRouter } from './routes/authRoutes';
import { journeyRouter } from './routes/journeyRoutes';
import { locationRouter } from './routes/locationRoutes';
import { monitoringRouter } from './routes/monitoringRoutes';
import { notificationRouter } from './routes/notificationRoutes';
import { predictionRouter } from './routes/predictionRoutes';
import { trainRouter } from './routes/trainRoutes';
import { userRouter } from './routes/userRoutes';
import { initializeEventDrivenPipeline } from './services/monitoring/monitoringService';

export function createApp() {
  initializeEventDrivenPipeline();

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.isTest ? 5000 : 500,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', async (_req, res) => {
    const supabase = await checkSupabaseHealth();
    res.json({
      success: true,
      data: {
        service: 'fog-mode-backend',
        status: 'OK',
        environment: env.nodeEnv,
        providers: {
          dynamoDb: env.dynamoDbMode,
          supabase,
          eventBus: env.eventBusMode,
          sns: env.snsMode,
          trainData: env.trainProviderMode,
          mlPrediction: env.mlProviderMode,
          otp: env.otpProviderMode,
          googleMapsConfigured: Boolean(env.googleMapsApiKey),
        },
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', userRouter);
  app.use('/api/journeys', journeyRouter);
  app.use('/api', trainRouter);
  app.use('/api/monitoring', monitoringRouter);
  app.use('/api/predictions', predictionRouter);
  app.use('/api/alternatives', alternativeRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api/location', locationRouter);

  app.use(errorHandler);
  return app;
}

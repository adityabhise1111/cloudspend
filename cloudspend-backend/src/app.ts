import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { corsOptions } from './config/cors';
import { env } from './config/env';
import { isDatabaseConnected } from './db/db';
import { isRedisConfigured } from './lib/redis';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware';
import aiRoutes from './routes/ai.routes';
import analyticsRoutes from './routes/analytics.routes';
import anomalyRoutes from './routes/anomaly.routes';
import billingRoutes from './routes/billing.routes';
import budgetRoutes from './routes/budget.routes';
import { sendSuccess } from './utils/apiResponse';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors(corsOptions));

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/health', (_req, res) => {
    sendSuccess(res, {
      status: 'ok',
      service: 'cloudspend-backend',
      database: isDatabaseConnected() ? 'connected' : 'disconnected',
      redis: isRedisConfigured() ? 'configured' : 'not_configured',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/billing', billingRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);
  app.use('/api/v1/anomalies', anomalyRoutes);
  app.use('/api/v1/budgets', budgetRoutes);
  app.use('/api/v1/ai', aiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

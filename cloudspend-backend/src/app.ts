import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { isDatabaseConnected } from './config/database';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { aiRoutes } from './modules/ai/ai.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { anomalyRoutes } from './modules/anomalies/anomaly.routes';
import { billingRoutes } from './modules/billing/billing.routes';
import { budgetRoutes } from './modules/budgets/budget.routes';
import { sendSuccess } from './utils/apiResponse';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CORS_ORIGIN_LIST.includes(origin) || env.NODE_ENV === 'test') {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization'],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    })
  );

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

import { Router } from 'express';
import { z } from 'zod';
import {
  getAnalyticsSummaryController,
  getCostAuditController,
  getCostDriversController,
} from '../controllers/analytics.controller';
import { requireClerkAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();
router.use(requireClerkAuth);

const summaryQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  groupBy: z.enum(['service', 'project', 'environment', 'day']).default('service'),
  currency: z.string().optional(),
});

const costAuditQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  currency: z.string().optional(),
  provider: z.string().optional(),
  project: z.string().optional(),
  environment: z.string().optional(),
});

const costDriversQuerySchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  comparisonStartDate: z.string().optional(),
  comparisonEndDate: z.string().optional(),
  currency: z.string().optional(),
  groupBy: z
    .enum(['service', 'resourceId', 'project', 'environment', 'region', 'provider'])
    .default('service'),
  service: z.string().optional(),
  project: z.string().optional(),
  environment: z.string().optional(),
  provider: z.string().optional(),
  region: z.string().optional(),
});

router.get('/summary', validateRequest({ query: summaryQuerySchema }), getAnalyticsSummaryController);
router.get('/cost-audit', validateRequest({ query: costAuditQuerySchema }), getCostAuditController);
router.get('/cost-drivers', validateRequest({ query: costDriversQuerySchema }), getCostDriversController);

export default router;

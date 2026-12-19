import { Router } from 'express';
import { z } from 'zod';
import { getAnalyticsSummaryController, getCostAuditController } from '../controllers/analytics.controller';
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

router.get('/summary', validateRequest({ query: summaryQuerySchema }), getAnalyticsSummaryController);
router.get('/cost-audit', validateRequest({ query: costAuditQuerySchema }), getCostAuditController);

export default router;

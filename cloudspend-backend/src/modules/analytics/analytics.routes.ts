import { Router } from 'express';
import { z } from 'zod';
import { requireClerkAuth } from '../../middleware/clerkAuth';
import { validateRequest } from '../../middleware/validateRequest';
import { getAnalyticsSummaryController } from './analytics.controller';

const router = Router();
router.use(requireClerkAuth);

const summaryQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  groupBy: z.enum(['service', 'project', 'environment', 'day']).default('service'),
  currency: z.string().optional(),
});

router.get(
  '/summary',
  validateRequest({ query: summaryQuerySchema }),
  getAnalyticsSummaryController
);

export const analyticsRoutes = router;

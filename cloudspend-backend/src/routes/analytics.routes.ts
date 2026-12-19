import { Router } from 'express';
import { z } from 'zod';
import { getAnalyticsSummaryController } from '../controllers/analytics.controller';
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

router.get('/summary', validateRequest({ query: summaryQuerySchema }), getAnalyticsSummaryController);

export default router;

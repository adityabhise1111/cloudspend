import { Router } from 'express';
import { z } from 'zod';
import { getAnomaliesController } from '../controllers/anomaly.controller';
import { requireClerkAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

const router = Router();
router.use(requireClerkAuth);

const anomaliesQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get('/', validateRequest({ query: anomaliesQuerySchema }), getAnomaliesController);

export default router;

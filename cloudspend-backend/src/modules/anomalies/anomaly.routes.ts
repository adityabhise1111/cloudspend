import { Response, Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  getAuthenticatedUserId,
  requireClerkAuth,
} from '../../middleware/clerkAuth';
import { validateRequest } from '../../middleware/validateRequest';
import { sendSuccess } from '../../utils/apiResponse';
import { getAnomaliesForUser } from './anomaly.service';

const router = Router();
router.use(requireClerkAuth);

const anomaliesQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get(
  '/',
  validateRequest({ query: anomaliesQuerySchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const query = res.locals.validated.query as { from?: string; to?: string };
    const result = await getAnomaliesForUser(userId, query);
    return sendSuccess(res, result);
  }
);

export const anomalyRoutes = router;

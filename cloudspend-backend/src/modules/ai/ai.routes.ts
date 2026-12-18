import { Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env';
import {
  AuthenticatedRequest,
  getAuthenticatedUserId,
  requireClerkAuth,
} from '../../middleware/clerkAuth';
import { validateRequest } from '../../middleware/validateRequest';
import { sendSuccess } from '../../utils/apiResponse';
import { answerPresetQuestion, explainAnomaly } from './ai.service';

const router = Router();
router.use(requireClerkAuth);

const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.AI_RATE_LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthenticatedRequest).userId || 'anonymous',
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many AI requests. Please wait a minute before trying again.',
        details: [],
      },
    });
  },
});

router.use(aiRateLimiter);

const explainAnomalySchema = z.object({
  service: z.string().min(1),
  date: z.string().min(10),
  currency: z.string().min(3).max(10).default('USD'),
});

const askSchema = z.object({
  questionType: z.enum([
    'top_service',
    'month_comparison',
    'environment_spend',
    'project_spend',
    'biggest_concern',
    'spend_increase',
  ]),
  currency: z.string().optional(),
});

router.post(
  '/explain-anomaly',
  validateRequest({ body: explainAnomalySchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const body = res.locals.validated.body as z.infer<typeof explainAnomalySchema>;
    const result = await explainAnomaly(userId, body);
    return sendSuccess(res, result);
  }
);

router.post(
  '/ask',
  validateRequest({ body: askSchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const body = res.locals.validated.body as z.infer<typeof askSchema>;
    const result = await answerPresetQuestion(userId, body.questionType, body.currency);
    return sendSuccess(res, result);
  }
);

export const aiRoutes = router;

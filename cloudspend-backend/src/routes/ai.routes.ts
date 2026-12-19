import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { askQuestionController, chatController, explainAnomalyController } from '../controllers/ai.controller';
import { AuthenticatedRequest, requireClerkAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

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

const chatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(2000),
      })
    )
    .max(10)
    .optional(),
  currency: z.string().optional(),
});

router.post('/explain-anomaly', validateRequest({ body: explainAnomalySchema }), explainAnomalyController);
router.post('/ask', validateRequest({ body: askSchema }), askQuestionController);
router.post('/chat', validateRequest({ body: chatSchema }), chatController);

export default router;

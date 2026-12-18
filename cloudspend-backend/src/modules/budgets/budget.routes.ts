import { Response, Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  getAuthenticatedUserId,
  requireClerkAuth,
} from '../../middleware/clerkAuth';
import { validateRequest } from '../../middleware/validateRequest';
import { sendSuccess } from '../../utils/apiResponse';
import { createBudget, deleteBudget, listBudgetsWithStatus } from './budget.service';

const router = Router();
router.use(requireClerkAuth);

const createBudgetSchema = z.object({
  name: z.string().min(1).max(100),
  amount: z.coerce.number().positive(),
  currency: z.string().min(3).max(10).default('USD'),
  period: z.literal('monthly').default('monthly'),
  scope: z
    .object({
      type: z.enum(['overall', 'service', 'project', 'environment']).default('overall'),
      value: z.string().optional(),
    })
    .default({ type: 'overall' }),
});

const listBudgetsQuerySchema = z.object({
  month: z.string().optional(),
});

const budgetIdParamsSchema = z.object({
  id: z.string().min(1),
});

router.post(
  '/',
  validateRequest({ body: createBudgetSchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const body = res.locals.validated.body as z.infer<typeof createBudgetSchema>;
    const budget = await createBudget(userId, body);
    return sendSuccess(res, budget, {}, 201);
  }
);

router.get(
  '/',
  validateRequest({ query: listBudgetsQuerySchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const query = res.locals.validated.query as { month?: string };
    const result = await listBudgetsWithStatus(userId, query.month);
    return sendSuccess(res, result.budgets, { month: result.month, count: result.budgets.length });
  }
);

router.delete(
  '/:id',
  validateRequest({ params: budgetIdParamsSchema }),
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    const userId = getAuthenticatedUserId(req);
    const { id } = res.locals.validated.params as { id: string };
    const result = await deleteBudget(userId, id);
    return sendSuccess(res, result);
  }
);

export const budgetRoutes = router;

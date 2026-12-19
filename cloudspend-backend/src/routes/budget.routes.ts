import { Router } from 'express';
import { z } from 'zod';
import { createBudgetController, deleteBudgetController, listBudgetsController } from '../controllers/budget.controller';
import { requireClerkAuth } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';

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

const listBudgetsQuerySchema = z.object({ month: z.string().optional() });
const budgetIdParamsSchema = z.object({ id: z.string().min(1) });

router.post('/', validateRequest({ body: createBudgetSchema }), createBudgetController);
router.get('/', validateRequest({ query: listBudgetsQuerySchema }), listBudgetsController);
router.delete('/:id', validateRequest({ params: budgetIdParamsSchema }), deleteBudgetController);

export default router;

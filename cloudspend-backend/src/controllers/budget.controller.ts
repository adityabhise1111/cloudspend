import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../middlewares/auth.middleware';
import { createBudget, CreateBudgetInput, deleteBudget, listBudgetsWithStatus } from '../services/budget.service';
import { sendSuccess } from '../utils/apiResponse';

export async function createBudgetController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const body = res.locals.validated.body as CreateBudgetInput;
  const budget = await createBudget(userId, body);
  return sendSuccess(res, budget, {}, 201);
}

export async function listBudgetsController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as { month?: string };
  const result = await listBudgetsWithStatus(userId, query.month);
  return sendSuccess(res, result.budgets, { month: result.month, count: result.budgets.length });
}

export async function deleteBudgetController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const { id } = res.locals.validated.params as { id: string };
  const result = await deleteBudget(userId, id);
  return sendSuccess(res, result);
}

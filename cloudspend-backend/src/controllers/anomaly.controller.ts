import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../middlewares/auth.middleware';
import { getAnomaliesForUser } from '../services/anomaly.service';
import { sendSuccess } from '../utils/apiResponse';

export async function getAnomaliesController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as { from?: string; to?: string };
  const result = await getAnomaliesForUser(userId, query);
  return sendSuccess(res, result);
}

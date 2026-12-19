import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../middlewares/auth.middleware';
import { AnalyticsGroupBy, getAnalyticsSummary } from '../services/analytics.service';
import { CostAuditQuery, getCostAuditForUser } from '../services/costAudit.service';
import { CostDriversQuery, getCostDriversForUser } from '../services/costDriver.service';
import { sendSuccess } from '../utils/apiResponse';

export async function getAnalyticsSummaryController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as {
    from?: string;
    to?: string;
    groupBy: AnalyticsGroupBy;
    currency?: string;
  };

  const summary = await getAnalyticsSummary(userId, query);
  return sendSuccess(res, summary);
}

export async function getCostAuditController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as CostAuditQuery;
  const result = await getCostAuditForUser(userId, query);
  return sendSuccess(res, result);
}

export async function getCostDriversController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as CostDriversQuery;
  const result = await getCostDriversForUser(userId, query);
  return sendSuccess(res, result);
}

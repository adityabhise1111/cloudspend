import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../../middleware/clerkAuth';
import { sendSuccess } from '../../utils/apiResponse';
import { AnalyticsGroupBy, getAnalyticsSummary } from './analytics.service';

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

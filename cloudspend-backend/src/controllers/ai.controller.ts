import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../middlewares/auth.middleware';
import {
  answerPresetQuestion,
  ChatTurnInput,
  chatWithSpendAssistant,
  explainAnomaly,
  ExplainAnomalyInput,
  PresetQuestionType,
} from '../services/ai.service';
import { sendSuccess } from '../utils/apiResponse';

export async function explainAnomalyController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const body = res.locals.validated.body as ExplainAnomalyInput;
  const result = await explainAnomaly(userId, body);
  return sendSuccess(res, result);
}

export async function askQuestionController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const body = res.locals.validated.body as { questionType: PresetQuestionType; currency?: string };
  const result = await answerPresetQuestion(userId, body.questionType, body.currency);
  return sendSuccess(res, result);
}

export async function chatController(req: AuthenticatedRequest, res: Response): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const body = res.locals.validated.body as {
    message: string;
    history?: ChatTurnInput[];
    currency?: string;
  };
  const result = await chatWithSpendAssistant(userId, body.message, body.history ?? [], body.currency);
  return sendSuccess(res, result);
}

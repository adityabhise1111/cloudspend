import { verifyToken } from '@clerk/express';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/apiResponse';

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

export async function requireClerkAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Bearer token is empty');
  }

  try {
    const payload = await verifyToken(token, {
      secretKey: env.CLERK_SECRET_KEY,
    });

    if (!payload || !payload.sub) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid session token');
    }

    req.userId = payload.sub;
    next();
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication failed');
  }
}

export function getAuthenticatedUserId(req: AuthenticatedRequest): string {
  if (!req.userId) {
    throw new AppError(401, 'UNAUTHORIZED', 'User is not authenticated');
  }
  return req.userId;
}

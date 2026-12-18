import { NextFunction, Request, Response } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import { AppError, sendError } from '../utils/apiResponse';

export function notFoundHandler(_req: Request, res: Response): Response {
  return sendError(res, 404, 'NOT_FOUND', 'Route not found');
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): Response {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request', details);
  }

  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return sendError(res, 413, 'FILE_TOO_LARGE', 'File exceeds maximum allowed size of 20 MB');
    }
    return sendError(res, 400, 'UPLOAD_ERROR', err.message);
  }

  if (err && typeof err === 'object' && 'name' in err) {
    const namedErr = err as { name?: string; message?: string; code?: number };
    if (namedErr.name === 'CastError') {
      return sendError(res, 400, 'INVALID_ID', 'Invalid resource identifier');
    }
    if (namedErr.name === 'ValidationError') {
      return sendError(res, 400, 'VALIDATION_ERROR', namedErr.message || 'Database validation failed');
    }
    if (namedErr.code === 11000) {
      return sendError(res, 409, 'DUPLICATE_RESOURCE', 'Resource already exists');
    }
  }

  console.error('Unhandled error:', err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

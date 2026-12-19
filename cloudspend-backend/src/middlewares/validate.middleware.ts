import { NextFunction, Request, Response } from 'express';
import { ZodTypeAny } from 'zod';

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

export interface ValidatedLocals {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const validated: ValidatedLocals = {};

    if (schemas.body) {
      validated.body = schemas.body.parse(req.body);
    }
    if (schemas.query) {
      validated.query = schemas.query.parse(req.query);
    }
    if (schemas.params) {
      validated.params = schemas.params.parse(req.params);
    }

    res.locals.validated = validated;
    next();
  };
}

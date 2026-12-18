import { Response } from 'express';
import { AuthenticatedRequest, getAuthenticatedUserId } from '../../middleware/clerkAuth';
import { AppError, sendSuccess } from '../../utils/apiResponse';
import {
  deleteUserImport,
  importBillingCsv,
  listBillingRecords,
  ListRecordsQuery,
  listUserImports,
  previewBillingCsv,
} from './billing.service';

export async function previewCsvController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  getAuthenticatedUserId(req);
  if (!req.file || !req.file.buffer) {
    throw new AppError(400, 'FILE_REQUIRED', 'Please upload a CSV file in the "file" field');
  }

  const preview = await previewBillingCsv(req.file.buffer);
  return sendSuccess(res, preview);
}

export async function importCsvController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  if (!req.file || !req.file.buffer) {
    throw new AppError(400, 'FILE_REQUIRED', 'Please upload a CSV file in the "file" field');
  }

  const result = await importBillingCsv(userId, req.file.originalname, req.file.buffer);
  return sendSuccess(res, result, {}, 201);
}

export async function listImportsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const imports = await listUserImports(userId);
  return sendSuccess(res, imports, { count: imports.length });
}

export async function deleteImportController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const { id } = res.locals.validated.params as { id: string };
  const result = await deleteUserImport(userId, id);
  return sendSuccess(res, result);
}

export async function listRecordsController(
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> {
  const userId = getAuthenticatedUserId(req);
  const query = res.locals.validated.query as ListRecordsQuery;
  const result = await listBillingRecords(userId, query);
  return sendSuccess(res, result.records, result.pagination);
}

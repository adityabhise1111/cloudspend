import { Router } from 'express';
import { z } from 'zod';
import { requireClerkAuth } from '../../middleware/clerkAuth';
import { csvUpload } from '../../middleware/upload';
import { validateRequest } from '../../middleware/validateRequest';
import {
  deleteImportController,
  importCsvController,
  listImportsController,
  listRecordsController,
  previewCsvController,
} from './billing.controller';

const router = Router();

router.use(requireClerkAuth);

const listRecordsQuerySchema = z.object({
  importId: z.string().optional(),
  service: z.string().optional(),
  project: z.string().optional(),
  environment: z.string().optional(),
  currency: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const importIdParamsSchema = z.object({
  id: z.string().min(1),
});

router.post('/preview', csvUpload.single('file'), previewCsvController);
router.post('/import', csvUpload.single('file'), importCsvController);
router.get('/imports', listImportsController);
router.delete(
  '/imports/:id',
  validateRequest({ params: importIdParamsSchema }),
  deleteImportController
);
router.get(
  '/records',
  validateRequest({ query: listRecordsQuerySchema }),
  listRecordsController
);

export const billingRoutes = router;

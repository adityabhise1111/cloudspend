import path from 'path';
import multer from 'multer';
import { env } from '../config/env';
import { AppError } from '../utils/apiResponse';

const maxFileSizeBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;

export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedMimeTypes = new Set([
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'text/plain',
      'application/octet-stream',
    ]);

    if (ext !== '.csv') {
      cb(new AppError(400, 'INVALID_FILE_TYPE', 'Only .csv files are supported'));
      return;
    }

    if (file.mimetype && !allowedMimeTypes.has(file.mimetype)) {
      cb(new AppError(400, 'INVALID_FILE_TYPE', `Unsupported file MIME type: ${file.mimetype}`));
      return;
    }

    cb(null, true);
  },
});

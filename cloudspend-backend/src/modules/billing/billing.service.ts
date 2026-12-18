import mongoose from 'mongoose';
import { BillingRecordModel } from '../../models/BillingRecord';
import { IImport, ImportModel } from '../../models/Import';
import { AppError } from '../../utils/apiResponse';
import { BatchRow, CsvPreviewResult, previewCsvBuffer, streamCsvBatches } from './csvParser';

const BATCH_SIZE = 1000;

export interface ImportCsvResult {
  importId: string;
  fileName: string;
  status: IImport['status'];
  sourceSchema: IImport['sourceSchema'];
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  currencySummary: IImport['currencySummary'];
}

export interface ListRecordsQuery {
  importId?: string;
  service?: string;
  project?: string;
  environment?: string;
  currency?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

export async function previewBillingCsv(buffer: Buffer): Promise<CsvPreviewResult> {
  return previewCsvBuffer(buffer);
}

export async function importBillingCsv(
  userId: string,
  fileName: string,
  buffer: Buffer
): Promise<ImportCsvResult> {
  const preview = await previewCsvBuffer(buffer);

  const importDoc = await ImportModel.create({
    userId,
    fileName,
    status: 'processing',
    sourceSchema: preview.detectedSchema,
    sourceCostField: preview.sourceCostField,
  });

  let insertedRows = 0;
  let duplicateRows = 0;

  try {
    const summary = await streamCsvBatches(buffer, BATCH_SIZE, async (batch: BatchRow[]) => {
      const docs = batch.map((row) => ({
        userId,
        importId: importDoc._id,
        usageDate: row.usageDate,
        service: row.service,
        usageType: row.usageType,
        resourceId: row.resourceId,
        cost: row.cost,
        currency: row.currency,
        project: row.project,
        environment: row.environment,
        businessUnit: row.businessUnit,
        region: row.region,
        provider: row.provider,
        chargeCategory: row.chargeCategory,
        chargeDescription: row.chargeDescription,
        tags: row.tags,
        dedupeKey: row.dedupeKey,
      }));

      try {
        const result = await BillingRecordModel.insertMany(docs, { ordered: false });
        insertedRows += result.length;
      } catch (err: unknown) {
        const bulkErr = err as {
          code?: number;
          writeErrors?: Array<{ code?: number; err?: { code?: number } }>;
          result?: { insertedCount?: number; nInserted?: number };
          insertedDocs?: unknown[];
        };

        if (bulkErr.writeErrors && Array.isArray(bulkErr.writeErrors)) {
          const nonDupErrors = bulkErr.writeErrors.filter(
            (we) => (we.code ?? we.err?.code) !== 11000
          );
          if (nonDupErrors.length > 0) {
            throw err;
          }
          const dupCount = bulkErr.writeErrors.length;
          const batchInserted =
            bulkErr.result?.insertedCount ??
            bulkErr.result?.nInserted ??
            bulkErr.insertedDocs?.length ??
            docs.length - dupCount;

          insertedRows += batchInserted;
          duplicateRows += dupCount;
        } else if (bulkErr.code === 11000) {
          duplicateRows += docs.length;
        } else {
          throw err;
        }
      }
    });

    importDoc.status = 'completed';
    importDoc.periodStart = summary.periodStart;
    importDoc.periodEnd = summary.periodEnd;
    importDoc.totalRows = summary.totalRows;
    importDoc.insertedRows = insertedRows;
    importDoc.duplicateRows = duplicateRows;
    importDoc.rejectedRows = summary.rejectedRows;
    importDoc.rejectionSample = summary.rejectionSample;
    importDoc.currencySummary = summary.currencySummary;
    await importDoc.save();

    return {
      importId: importDoc._id.toString(),
      fileName: importDoc.fileName,
      status: importDoc.status,
      sourceSchema: importDoc.sourceSchema,
      totalRows: importDoc.totalRows,
      insertedRows: importDoc.insertedRows,
      duplicateRows: importDoc.duplicateRows,
      rejectedRows: importDoc.rejectedRows,
      periodStart: importDoc.periodStart,
      periodEnd: importDoc.periodEnd,
      currencySummary: importDoc.currencySummary,
    };
  } catch (err) {
    importDoc.status = 'failed';
    importDoc.insertedRows = insertedRows;
    importDoc.duplicateRows = duplicateRows;
    await importDoc.save().catch(() => undefined);
    throw err;
  }
}

export async function listUserImports(userId: string) {
  const imports = await ImportModel.find({ userId })
    .sort({ createdAt: -1 })
    .lean();

  return imports.map((imp) => ({
    ...imp,
    id: imp._id.toString(),
  }));
}

export async function deleteUserImport(userId: string, importId: string) {
  if (!mongoose.Types.ObjectId.isValid(importId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid import ID');
  }

  const importDoc = await ImportModel.findOne({ _id: importId, userId });
  if (!importDoc) {
    throw new AppError(404, 'IMPORT_NOT_FOUND', 'Import not found');
  }

  const session = await mongoose.startSession();
  try {
    let deletedRecordsCount = 0;
    try {
      await session.withTransaction(async () => {
        const recordResult = await BillingRecordModel.deleteMany(
          { importId: importDoc._id, userId },
          { session }
        );
        deletedRecordsCount = recordResult.deletedCount ?? 0;
        await ImportModel.deleteOne({ _id: importDoc._id, userId }, { session });
      });
    } catch (txErr: unknown) {
      const msg = txErr instanceof Error ? txErr.message : '';
      const isUnsupportedTx =
        msg.includes('Transaction numbers are only allowed') ||
        msg.includes('replica set') ||
        (txErr as { code?: number }).code === 20;

      if (!isUnsupportedTx) {
        throw txErr;
      }

      const recordResult = await BillingRecordModel.deleteMany({
        importId: importDoc._id,
        userId,
      });
      deletedRecordsCount = recordResult.deletedCount ?? 0;
      await ImportModel.deleteOne({ _id: importDoc._id, userId });
    }

    return {
      deletedImportId: importId,
      deletedRecordsCount,
    };
  } finally {
    await session.endSession();
  }
}

export async function listBillingRecords(userId: string, query: ListRecordsQuery) {
  const filter: Record<string, unknown> = { userId };

  if (query.importId) {
    if (!mongoose.Types.ObjectId.isValid(query.importId)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid importId');
    }
    filter.importId = new mongoose.Types.ObjectId(query.importId);
  }
  if (query.service) filter.service = query.service;
  if (query.project) filter.project = query.project;
  if (query.environment) filter.environment = query.environment;
  if (query.currency) filter.currency = query.currency.toUpperCase();

  if (query.from || query.to) {
    const dateFilter: { $gte?: Date; $lte?: Date } = {};
    if (query.from) dateFilter.$gte = new Date(query.from);
    if (query.to) {
      const toDate = new Date(query.to);
      if (query.to.length === 10) {
        toDate.setUTCHours(23, 59, 59, 999);
      }
      dateFilter.$lte = toDate;
    }
    filter.usageDate = dateFilter;
  }

  const skip = (query.page - 1) * query.limit;

  const [records, total] = await Promise.all([
    BillingRecordModel.find(filter)
      .sort({ usageDate: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    BillingRecordModel.countDocuments(filter),
  ]);

  return {
    records: records.map((r) => ({
      ...r,
      id: r._id.toString(),
      importId: r.importId.toString(),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 1,
    },
  };
}

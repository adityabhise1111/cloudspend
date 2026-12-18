import { Readable } from 'stream';
import { parse } from 'csv-parse';
import { ICurrencySummary, IRejectionSample, SourceSchema } from '../../models/Import';
import { AppError } from '../../utils/apiResponse';
import { awsCurAdapter } from './adapters/awsCurAdapter';
import { focusAdapter } from './adapters/focusAdapter';
import { CsvAdapter, NormalizedBillingRow } from './adapters/types';
import { detectCsvSchema } from './schemaDetector';

const MAX_REJECTION_SAMPLES = 20;
const PREVIEW_RECORD_LIMIT = 50;

export interface PreviewRecord {
  usageDate: string;
  service: string;
  usageType: string;
  resourceId: string;
  cost: number;
  currency: string;
  project: string;
  environment: string;
  businessUnit: string;
  region: string;
  provider: string;
}

export interface CsvPreviewResult {
  detectedSchema: SourceSchema;
  sourceCostField: string;
  periodStart: string | null;
  periodEnd: string | null;
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  rejectionSample: IRejectionSample[];
  currencySummary: ICurrencySummary[];
  warnings: string[];
  previewRecords: PreviewRecord[];
}

export interface CsvStreamSummary {
  detectedSchema: SourceSchema;
  sourceCostField: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  rejectionSample: IRejectionSample[];
  currencySummary: ICurrencySummary[];
}

export interface BatchRow extends NormalizedBillingRow {
  dedupeKey: string;
}

function getAdapter(schema: SourceSchema): CsvAdapter {
  return schema === 'focus' ? focusAdapter : awsCurAdapter;
}

export async function previewCsvBuffer(buffer: Buffer): Promise<CsvPreviewResult> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file is empty');
  }

  let adapter: CsvAdapter | null = null;
  let totalRows = 0;
  let validRows = 0;
  let rejectedRows = 0;
  let negativeCostRows = 0;
  let untaggedRows = 0;
  let minDate: Date | null = null;
  let maxDate: Date | null = null;
  const rejectionSample: IRejectionSample[] = [];
  const currencyMap = new Map<string, { totalCost: number; recordCount: number }>();
  const previewRecords: PreviewRecord[] = [];

  const parser = Readable.from(buffer).pipe(
    parse({
      columns: true,
      bom: true,
      trim: true,
      skip_empty_lines: true,
    })
  );

  try {
    for await (const rawRecord of parser as AsyncIterable<Record<string, string>>) {
      totalRows += 1;

      if (!adapter) {
        const headers = Object.keys(rawRecord);
        const detected = detectCsvSchema(headers);
        adapter = getAdapter(detected.schema);
      }

      try {
        const normalized = adapter.normalizeRow(rawRecord);
        validRows += 1;

        if (normalized.cost < 0) {
          negativeCostRows += 1;
        }
        if (normalized.project === 'Untagged' && normalized.environment === 'Untagged') {
          untaggedRows += 1;
        }

        const effectiveStart = normalized.periodStart || normalized.usageDate;
        const effectiveEnd = normalized.periodEnd || normalized.usageDate;

        if (!minDate || effectiveStart < minDate) minDate = effectiveStart;
        if (!maxDate || effectiveEnd > maxDate) maxDate = effectiveEnd;

        const existingCurrency = currencyMap.get(normalized.currency) || {
          totalCost: 0,
          recordCount: 0,
        };
        existingCurrency.totalCost += normalized.cost;
        existingCurrency.recordCount += 1;
        currencyMap.set(normalized.currency, existingCurrency);

        if (previewRecords.length < PREVIEW_RECORD_LIMIT) {
          previewRecords.push({
            usageDate: normalized.usageDate.toISOString(),
            service: normalized.service,
            usageType: normalized.usageType,
            resourceId: normalized.resourceId,
            cost: normalized.cost,
            currency: normalized.currency,
            project: normalized.project,
            environment: normalized.environment,
            businessUnit: normalized.businessUnit,
            region: normalized.region,
            provider: normalized.provider,
          });
        }
      } catch (rowErr) {
        rejectedRows += 1;
        if (rejectionSample.length < MAX_REJECTION_SAMPLES) {
          rejectionSample.push({
            rowNumber: totalRows,
            reason: rowErr instanceof Error ? rowErr.message : 'Invalid row',
          });
        }
      }
    }
  } catch (parseErr) {
    if (parseErr instanceof AppError) {
      throw parseErr;
    }
    throw new AppError(
      400,
      'INVALID_CSV',
      parseErr instanceof Error ? `Failed to parse CSV: ${parseErr.message}` : 'Failed to parse CSV'
    );
  }

  if (totalRows === 0 || !adapter) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file contains no data rows');
  }

  const currencySummary: ICurrencySummary[] = Array.from(currencyMap.entries()).map(
    ([currency, stats]) => ({
      currency,
      totalCost: Number(stats.totalCost.toFixed(6)),
      recordCount: stats.recordCount,
    })
  );

  const warnings: string[] = [];
  if (negativeCostRows > 0) {
    warnings.push(
      `${negativeCostRows} record(s) contain negative costs (credits or adjustments) and are included in totals.`
    );
  }
  if (untaggedRows > 0) {
    warnings.push(
      `${untaggedRows} record(s) have no project or environment tags and will be grouped as "Untagged".`
    );
  }
  if (rejectedRows > 0) {
    warnings.push(`${rejectedRows} record(s) failed validation and will be skipped on import.`);
  }
  if (currencySummary.length > 1) {
    warnings.push(
      `Multiple currencies detected (${currencySummary.map((c) => c.currency).join(', ')}). Totals are tracked separately per currency.`
    );
  }

  return {
    detectedSchema: adapter.schema,
    sourceCostField: adapter.sourceCostField,
    periodStart: minDate ? minDate.toISOString() : null,
    periodEnd: maxDate ? maxDate.toISOString() : null,
    totalRows,
    validRows,
    rejectedRows,
    rejectionSample,
    currencySummary,
    warnings,
    previewRecords,
  };
}

export async function streamCsvBatches(
  buffer: Buffer,
  batchSize: number,
  onBatch: (batch: BatchRow[]) => Promise<void>
): Promise<CsvStreamSummary> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file is empty');
  }

  let adapter: CsvAdapter | null = null;
  let totalRows = 0;
  let validRows = 0;
  let rejectedRows = 0;
  let minDate: Date | null = null;
  let maxDate: Date | null = null;
  const rejectionSample: IRejectionSample[] = [];
  const currencyMap = new Map<string, { totalCost: number; recordCount: number }>();
  const fingerprintOccurrences = new Map<string, number>();
  let batch: BatchRow[] = [];

  const parser = Readable.from(buffer).pipe(
    parse({
      columns: true,
      bom: true,
      trim: true,
      skip_empty_lines: true,
    })
  );

  try {
    for await (const rawRecord of parser as AsyncIterable<Record<string, string>>) {
      totalRows += 1;

      if (!adapter) {
        const headers = Object.keys(rawRecord);
        const detected = detectCsvSchema(headers);
        adapter = getAdapter(detected.schema);
      }

      try {
        const normalized = adapter.normalizeRow(rawRecord);
        validRows += 1;

        let dedupeKey = normalized.baseDedupeKey;
        if (!normalized.hasStableId) {
          const count = (fingerprintOccurrences.get(dedupeKey) || 0) + 1;
          fingerprintOccurrences.set(dedupeKey, count);
          dedupeKey = `${dedupeKey}:occ:${count}`;
        }

        const effectiveStart = normalized.periodStart || normalized.usageDate;
        const effectiveEnd = normalized.periodEnd || normalized.usageDate;
        if (!minDate || effectiveStart < minDate) minDate = effectiveStart;
        if (!maxDate || effectiveEnd > maxDate) maxDate = effectiveEnd;

        const existingCurrency = currencyMap.get(normalized.currency) || {
          totalCost: 0,
          recordCount: 0,
        };
        existingCurrency.totalCost += normalized.cost;
        existingCurrency.recordCount += 1;
        currencyMap.set(normalized.currency, existingCurrency);

        batch.push({
          ...normalized,
          dedupeKey,
        });

        if (batch.length >= batchSize) {
          await onBatch(batch);
          batch = [];
        }
      } catch (rowErr) {
        rejectedRows += 1;
        if (rejectionSample.length < MAX_REJECTION_SAMPLES) {
          rejectionSample.push({
            rowNumber: totalRows,
            reason: rowErr instanceof Error ? rowErr.message : 'Invalid row',
          });
        }
      }
    }

    if (batch.length > 0) {
      await onBatch(batch);
      batch = [];
    }
  } catch (parseErr) {
    if (parseErr instanceof AppError) {
      throw parseErr;
    }
    throw new AppError(
      400,
      'INVALID_CSV',
      parseErr instanceof Error ? `Failed to parse CSV: ${parseErr.message}` : 'Failed to parse CSV'
    );
  }

  if (totalRows === 0 || !adapter) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file contains no data rows');
  }

  const currencySummary: ICurrencySummary[] = Array.from(currencyMap.entries()).map(
    ([currency, stats]) => ({
      currency,
      totalCost: Number(stats.totalCost.toFixed(6)),
      recordCount: stats.recordCount,
    })
  );

  return {
    detectedSchema: adapter.schema,
    sourceCostField: adapter.sourceCostField,
    periodStart: minDate,
    periodEnd: maxDate,
    totalRows,
    validRows,
    rejectedRows,
    rejectionSample,
    currencySummary,
  };
}

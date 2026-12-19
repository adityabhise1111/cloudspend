import crypto from 'crypto';
import { Readable } from 'stream';
import { parse } from 'csv-parse';
import { ICurrencySummary, IRejectionSample, SourceSchema } from '../model/import.model';
import { AppError } from './apiResponse';

const MAX_REJECTION_SAMPLES = 20;
const PREVIEW_RECORD_LIMIT = 50;

const FOCUS_REQUIRED_HEADERS = ['BilledCost', 'BillingCurrency', 'ServiceName', 'ChargePeriodStart'];
const AWS_CUR_REQUIRED_HEADERS = [
  'lineItem/UnblendedCost',
  'lineItem/CurrencyCode',
  'lineItem/ProductCode',
  'lineItem/UsageStartDate',
];

export interface NormalizedBillingRow {
  usageDate: Date;
  periodStart: Date | null;
  periodEnd: Date | null;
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
  chargeCategory: string;
  chargeDescription: string;
  tags: Record<string, string>;
  baseDedupeKey: string;
  hasStableId: boolean;
}

export interface BatchRow extends NormalizedBillingRow {
  dedupeKey: string;
}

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

export function detectCsvSchema(headers: string[]): { schema: SourceSchema; sourceCostField: string } {
  const headerSet = new Set(headers.map((h) => h.trim()));

  if (FOCUS_REQUIRED_HEADERS.every((req) => headerSet.has(req))) {
    return { schema: 'focus', sourceCostField: 'BilledCost' };
  }
  if (AWS_CUR_REQUIRED_HEADERS.every((req) => headerSet.has(req))) {
    return { schema: 'aws_cur', sourceCostField: 'lineItem/UnblendedCost' };
  }

  throw new AppError(
    400,
    'UNSUPPORTED_SCHEMA',
    `Unsupported CSV schema. Expected FOCUS headers (${FOCUS_REQUIRED_HEADERS.join(', ')}) or native AWS CUR headers (${AWS_CUR_REQUIRED_HEADERS.join(', ')}).`
  );
}

function cleanValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  return str === '' || str.toUpperCase() === 'NULL' ? '' : str;
}

function parseCost(rawValue: string, fieldName: string): number {
  if (!rawValue) throw new Error(`Missing ${fieldName}`);
  const num = Number(rawValue);
  if (!Number.isFinite(num)) throw new Error(`Invalid numeric ${fieldName}: "${rawValue}"`);
  return num;
}

function parseDate(rawValue: string, fieldName: string): Date {
  if (!rawValue) throw new Error(`Missing ${fieldName}`);
  const normalized = rawValue.includes('T')
    ? rawValue
    : rawValue.replace(' ', 'T') + (rawValue.endsWith('Z') ? '' : 'Z');
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const fallback = new Date(rawValue);
  if (!Number.isNaN(fallback.getTime())) return fallback;
  throw new Error(`Invalid date for ${fieldName}: "${rawValue}"`);
}

function parseOptionalDate(rawValue: string): Date | null {
  if (!rawValue) return null;
  try {
    return parseDate(rawValue, 'date');
  } catch {
    return null;
  }
}

function extractFocusTags(rawTags: string) {
  if (!rawTags) {
    return { tags: {} as Record<string, string>, project: 'Untagged', environment: 'Untagged', businessUnit: 'Untagged' };
  }
  try {
    const parsed = JSON.parse(rawTags);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { tags: {} as Record<string, string>, project: 'Untagged', environment: 'Untagged', businessUnit: 'Untagged' };
    }
    const tags: Record<string, string> = {};
    const lowerMap = new Map<string, string>();
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const key = String(k).trim();
      const val = v === null || v === undefined ? '' : String(v).trim();
      if (key && val && val.toUpperCase() !== 'NULL') {
        tags[key] = val;
        lowerMap.set(key.toLowerCase(), val);
      }
    }
    return {
      tags,
      project: lowerMap.get('project') || lowerMap.get('application') || lowerMap.get('app') || lowerMap.get('service_project') || 'Untagged',
      environment: lowerMap.get('environment') || lowerMap.get('env') || lowerMap.get('stage') || 'Untagged',
      businessUnit: lowerMap.get('business_unit') || lowerMap.get('businessunit') || lowerMap.get('bu') || lowerMap.get('cost_center') || lowerMap.get('team') || 'Untagged',
    };
  } catch {
    return { tags: {} as Record<string, string>, project: 'Untagged', environment: 'Untagged', businessUnit: 'Untagged' };
  }
}

function buildFingerprint(prefix: string, parts: string[]): string {
  return `${prefix}:fp:` + crypto.createHash('sha256').update(parts.join('|')).digest('hex');
}

function normalizeFocusRow(raw: Record<string, string>): NormalizedBillingRow {
  const cost = parseCost(cleanValue(raw['BilledCost']), 'BilledCost');
  const currency = cleanValue(raw['BillingCurrency']).toUpperCase();
  if (!currency) throw new Error('Missing BillingCurrency');

  const service = cleanValue(raw['ServiceName']);
  if (!service) throw new Error('Missing ServiceName');

  const usageDate = parseDate(cleanValue(raw['ChargePeriodStart']), 'ChargePeriodStart');
  const resourceId = cleanValue(raw['ResourceId']);
  const chargeDescription = cleanValue(raw['ChargeDescription']);
  const chargeCategory = cleanValue(raw['ChargeCategory']);
  const usageType = cleanValue(raw['ConsumedUnit']) || cleanValue(raw['ServiceCategory']) || chargeCategory || '';
  const { tags, project, environment, businessUnit } = extractFocusTags(cleanValue(raw['Tags']));
  const sourceId = cleanValue(raw['Id']);
  const hasStableId = sourceId.length > 0;

  return {
    usageDate,
    periodStart: parseOptionalDate(cleanValue(raw['BillingPeriodStart'])),
    periodEnd: parseOptionalDate(cleanValue(raw['BillingPeriodEnd'])),
    service,
    usageType,
    resourceId,
    cost,
    currency,
    project,
    environment,
    businessUnit,
    region: cleanValue(raw['RegionName']) || cleanValue(raw['RegionId']),
    provider: cleanValue(raw['ProviderName']),
    chargeCategory,
    chargeDescription,
    tags,
    hasStableId,
    baseDedupeKey: hasStableId
      ? `focus:id:${sourceId}`
      : buildFingerprint('focus', [usageDate.toISOString(), service, resourceId, cost.toString(), currency, usageType, chargeDescription, cleanValue(raw['SubAccountId'])]),
  };
}

function normalizeAwsCurRow(raw: Record<string, string>): NormalizedBillingRow {
  const cost = parseCost(cleanValue(raw['lineItem/UnblendedCost']), 'lineItem/UnblendedCost');
  const currency = cleanValue(raw['lineItem/CurrencyCode']).toUpperCase();
  if (!currency) throw new Error('Missing lineItem/CurrencyCode');

  const service = cleanValue(raw['lineItem/ProductCode']);
  if (!service) throw new Error('Missing lineItem/ProductCode');

  const usageDate = parseDate(cleanValue(raw['lineItem/UsageStartDate']), 'lineItem/UsageStartDate');
  const resourceId = cleanValue(raw['lineItem/ResourceId']);
  const usageType = cleanValue(raw['lineItem/UsageType']);
  const chargeDescription = cleanValue(raw['lineItem/LineItemDescription']);
  const sourceId = cleanValue(raw['identity/LineItemId']);

  const tags: Record<string, string> = {};
  let project = 'Untagged';
  let environment = 'Untagged';
  let businessUnit = 'Untagged';

  for (const [col, val] of Object.entries(raw)) {
    if (col.startsWith('resourceTags/user:')) {
      const tagKey = col.slice('resourceTags/user:'.length).trim();
      const tagVal = cleanValue(val);
      if (tagKey && tagVal) {
        tags[tagKey] = tagVal;
        const lower = tagKey.toLowerCase();
        if (['project', 'application', 'app'].includes(lower)) project = tagVal;
        if (['environment', 'env', 'stage'].includes(lower)) environment = tagVal;
        if (['business_unit', 'businessunit', 'bu'].includes(lower)) businessUnit = tagVal;
      }
    }
  }

  const hasStableId = sourceId.length > 0;
  return {
    usageDate,
    periodStart: parseOptionalDate(cleanValue(raw['bill/BillingPeriodStartDate'])),
    periodEnd: parseOptionalDate(cleanValue(raw['bill/BillingPeriodEndDate'])),
    service,
    usageType,
    resourceId,
    cost,
    currency,
    project,
    environment,
    businessUnit,
    region: cleanValue(raw['product/region']),
    provider: 'AWS',
    chargeCategory: cleanValue(raw['lineItem/LineItemType']),
    chargeDescription,
    tags,
    hasStableId,
    baseDedupeKey: hasStableId
      ? `cur:id:${sourceId}`
      : buildFingerprint('cur', [usageDate.toISOString(), service, resourceId, cost.toString(), currency, usageType, chargeDescription]),
  };
}

function normalizeRow(schema: SourceSchema, raw: Record<string, string>): NormalizedBillingRow {
  return schema === 'focus' ? normalizeFocusRow(raw) : normalizeAwsCurRow(raw);
}

export async function previewCsvBuffer(buffer: Buffer): Promise<CsvPreviewResult> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file is empty');
  }

  let detected: { schema: SourceSchema; sourceCostField: string } | null = null;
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
    parse({ columns: true, bom: true, trim: true, skip_empty_lines: true })
  );

  try {
    for await (const rawRecord of parser as AsyncIterable<Record<string, string>>) {
      totalRows += 1;
      if (!detected) detected = detectCsvSchema(Object.keys(rawRecord));

      try {
        const row = normalizeRow(detected.schema, rawRecord);
        validRows += 1;
        if (row.cost < 0) negativeCostRows += 1;
        if (row.project === 'Untagged' && row.environment === 'Untagged') untaggedRows += 1;

        const start = row.periodStart || row.usageDate;
        const end = row.periodEnd || row.usageDate;
        if (!minDate || start < minDate) minDate = start;
        if (!maxDate || end > maxDate) maxDate = end;

        const curr = currencyMap.get(row.currency) || { totalCost: 0, recordCount: 0 };
        curr.totalCost += row.cost;
        curr.recordCount += 1;
        currencyMap.set(row.currency, curr);

        if (previewRecords.length < PREVIEW_RECORD_LIMIT) {
          previewRecords.push({
            usageDate: row.usageDate.toISOString(),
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
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, 'INVALID_CSV', err instanceof Error ? `Failed to parse CSV: ${err.message}` : 'Failed to parse CSV');
  }

  if (totalRows === 0 || !detected) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file contains no data rows');
  }

  const currencySummary: ICurrencySummary[] = Array.from(currencyMap.entries()).map(([currency, stats]) => ({
    currency,
    totalCost: Number(stats.totalCost.toFixed(6)),
    recordCount: stats.recordCount,
  }));

  const warnings: string[] = [];
  if (negativeCostRows > 0) warnings.push(`${negativeCostRows} record(s) contain negative costs (credits or adjustments) and are included in totals.`);
  if (untaggedRows > 0) warnings.push(`${untaggedRows} record(s) have no project or environment tags and will be grouped as "Untagged".`);
  if (rejectedRows > 0) warnings.push(`${rejectedRows} record(s) failed validation and will be skipped on import.`);
  if (currencySummary.length > 1) warnings.push(`Multiple currencies detected (${currencySummary.map((c) => c.currency).join(', ')}). Totals are tracked separately per currency.`);

  return {
    detectedSchema: detected.schema,
    sourceCostField: detected.sourceCostField,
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

  let detected: { schema: SourceSchema; sourceCostField: string } | null = null;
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
    parse({ columns: true, bom: true, trim: true, skip_empty_lines: true })
  );

  try {
    for await (const rawRecord of parser as AsyncIterable<Record<string, string>>) {
      totalRows += 1;
      if (!detected) detected = detectCsvSchema(Object.keys(rawRecord));

      try {
        const row = normalizeRow(detected.schema, rawRecord);
        validRows += 1;

        let dedupeKey = row.baseDedupeKey;
        if (!row.hasStableId) {
          const count = (fingerprintOccurrences.get(dedupeKey) || 0) + 1;
          fingerprintOccurrences.set(dedupeKey, count);
          dedupeKey = `${dedupeKey}:occ:${count}`;
        }

        const start = row.periodStart || row.usageDate;
        const end = row.periodEnd || row.usageDate;
        if (!minDate || start < minDate) minDate = start;
        if (!maxDate || end > maxDate) maxDate = end;

        const curr = currencyMap.get(row.currency) || { totalCost: 0, recordCount: 0 };
        curr.totalCost += row.cost;
        curr.recordCount += 1;
        currencyMap.set(row.currency, curr);

        batch.push({ ...row, dedupeKey });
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
    if (batch.length > 0) await onBatch(batch);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(400, 'INVALID_CSV', err instanceof Error ? `Failed to parse CSV: ${err.message}` : 'Failed to parse CSV');
  }

  if (totalRows === 0 || !detected) {
    throw new AppError(400, 'EMPTY_CSV', 'Uploaded CSV file contains no data rows');
  }

  return {
    detectedSchema: detected.schema,
    sourceCostField: detected.sourceCostField,
    periodStart: minDate,
    periodEnd: maxDate,
    totalRows,
    validRows,
    rejectedRows,
    rejectionSample,
    currencySummary: Array.from(currencyMap.entries()).map(([currency, stats]) => ({
      currency,
      totalCost: Number(stats.totalCost.toFixed(6)),
      recordCount: stats.recordCount,
    })),
  };
}

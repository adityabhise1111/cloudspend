import { SourceSchema } from '../../../models/Import';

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

export interface CsvAdapter {
  schema: SourceSchema;
  sourceCostField: string;
  normalizeRow(raw: Record<string, string>): NormalizedBillingRow;
}

export function cleanCsvValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (str === '' || str.toUpperCase() === 'NULL') return '';
  return str;
}

export function parseCostNumber(rawValue: string, fieldName: string): number {
  if (!rawValue) {
    throw new Error(`Missing ${fieldName}`);
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric ${fieldName}: "${rawValue}"`);
  }
  return num;
}

export function parseIsoOrSqlDate(rawValue: string, fieldName: string): Date {
  if (!rawValue) {
    throw new Error(`Missing ${fieldName}`);
  }
  const normalized = rawValue.includes('T') ? rawValue : rawValue.replace(' ', 'T') + (rawValue.endsWith('Z') ? '' : 'Z');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date(rawValue);
    if (Number.isNaN(fallback.getTime())) {
      throw new Error(`Invalid date for ${fieldName}: "${rawValue}"`);
    }
    return fallback;
  }
  return parsed;
}

export function parseOptionalDate(rawValue: string): Date | null {
  if (!rawValue) return null;
  try {
    return parseIsoOrSqlDate(rawValue, 'date');
  } catch {
    return null;
  }
}

export function extractNormalizedTags(rawTags: string): {
  tags: Record<string, string>;
  project: string;
  environment: string;
  businessUnit: string;
  tagWarning?: string;
} {
  if (!rawTags) {
    return {
      tags: {},
      project: 'Untagged',
      environment: 'Untagged',
      businessUnit: 'Untagged',
    };
  }

  try {
    const parsed = JSON.parse(rawTags);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        tags: {},
        project: 'Untagged',
        environment: 'Untagged',
        businessUnit: 'Untagged',
        tagWarning: 'Non-object JSON in Tags column',
      };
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

    const project =
      lowerMap.get('project') ||
      lowerMap.get('application') ||
      lowerMap.get('app') ||
      lowerMap.get('service_project') ||
      'Untagged';

    const environment =
      lowerMap.get('environment') ||
      lowerMap.get('env') ||
      lowerMap.get('stage') ||
      'Untagged';

    const businessUnit =
      lowerMap.get('business_unit') ||
      lowerMap.get('businessunit') ||
      lowerMap.get('bu') ||
      lowerMap.get('cost_center') ||
      lowerMap.get('team') ||
      'Untagged';

    return { tags, project, environment, businessUnit };
  } catch {
    return {
      tags: {},
      project: 'Untagged',
      environment: 'Untagged',
      businessUnit: 'Untagged',
      tagWarning: 'Malformed JSON in Tags column',
    };
  }
}

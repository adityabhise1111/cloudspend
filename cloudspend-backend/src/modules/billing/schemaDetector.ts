import { SourceSchema } from '../../models/Import';
import { AppError } from '../../utils/apiResponse';

export interface DetectedSchemaResult {
  schema: SourceSchema;
  sourceCostField: string;
}

const FOCUS_REQUIRED_HEADERS = [
  'BilledCost',
  'BillingCurrency',
  'ServiceName',
  'ChargePeriodStart',
];

const AWS_CUR_REQUIRED_HEADERS = [
  'lineItem/UnblendedCost',
  'lineItem/CurrencyCode',
  'lineItem/ProductCode',
  'lineItem/UsageStartDate',
];

export function detectCsvSchema(headers: string[]): DetectedSchemaResult {
  const headerSet = new Set(headers.map((h) => h.trim()));

  const hasFocus = FOCUS_REQUIRED_HEADERS.every((req) => headerSet.has(req));
  if (hasFocus) {
    return {
      schema: 'focus',
      sourceCostField: 'BilledCost',
    };
  }

  const hasAwsCur = AWS_CUR_REQUIRED_HEADERS.every((req) => headerSet.has(req));
  if (hasAwsCur) {
    return {
      schema: 'aws_cur',
      sourceCostField: 'lineItem/UnblendedCost',
    };
  }

  throw new AppError(
    400,
    'UNSUPPORTED_SCHEMA',
    `Unsupported CSV schema. Expected FOCUS headers (${FOCUS_REQUIRED_HEADERS.join(', ')}) or native AWS CUR headers (${AWS_CUR_REQUIRED_HEADERS.join(', ')}).`
  );
}

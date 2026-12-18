import crypto from 'crypto';
import {
  cleanCsvValue,
  CsvAdapter,
  NormalizedBillingRow,
  parseCostNumber,
  parseIsoOrSqlDate,
  parseOptionalDate,
} from './types';

export const awsCurAdapter: CsvAdapter = {
  schema: 'aws_cur',
  sourceCostField: 'lineItem/UnblendedCost',

  normalizeRow(raw: Record<string, string>): NormalizedBillingRow {
    const cost = parseCostNumber(
      cleanCsvValue(raw['lineItem/UnblendedCost']),
      'lineItem/UnblendedCost'
    );
    const currency = cleanCsvValue(raw['lineItem/CurrencyCode']).toUpperCase();
    if (!currency) {
      throw new Error('Missing lineItem/CurrencyCode');
    }

    const service = cleanCsvValue(raw['lineItem/ProductCode']);
    if (!service) {
      throw new Error('Missing lineItem/ProductCode');
    }

    const usageDate = parseIsoOrSqlDate(
      cleanCsvValue(raw['lineItem/UsageStartDate']),
      'lineItem/UsageStartDate'
    );
    const periodStart = parseOptionalDate(cleanCsvValue(raw['bill/BillingPeriodStartDate']));
    const periodEnd = parseOptionalDate(cleanCsvValue(raw['bill/BillingPeriodEndDate']));

    const resourceId = cleanCsvValue(raw['lineItem/ResourceId']);
    const usageType = cleanCsvValue(raw['lineItem/UsageType']);
    const chargeDescription = cleanCsvValue(raw['lineItem/LineItemDescription']);
    const chargeCategory = cleanCsvValue(raw['lineItem/LineItemType']);
    const region = cleanCsvValue(raw['product/region']);
    const sourceId = cleanCsvValue(raw['identity/LineItemId']);

    const tags: Record<string, string> = {};
    let project = 'Untagged';
    let environment = 'Untagged';
    let businessUnit = 'Untagged';

    for (const [col, val] of Object.entries(raw)) {
      if (col.startsWith('resourceTags/user:')) {
        const tagKey = col.slice('resourceTags/user:'.length).trim();
        const tagVal = cleanCsvValue(val);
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
    const baseDedupeKey = hasStableId
      ? `cur:id:${sourceId}`
      : 'cur:fp:' +
        crypto
          .createHash('sha256')
          .update(
            [
              usageDate.toISOString(),
              service,
              resourceId,
              cost.toString(),
              currency,
              usageType,
              chargeDescription,
            ].join('|')
          )
          .digest('hex');

    return {
      usageDate,
      periodStart,
      periodEnd,
      service,
      usageType,
      resourceId,
      cost,
      currency,
      project,
      environment,
      businessUnit,
      region,
      provider: 'AWS',
      chargeCategory,
      chargeDescription,
      tags,
      baseDedupeKey,
      hasStableId,
    };
  },
};

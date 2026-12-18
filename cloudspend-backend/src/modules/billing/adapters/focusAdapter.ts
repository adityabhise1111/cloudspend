import crypto from 'crypto';
import {
  cleanCsvValue,
  CsvAdapter,
  extractNormalizedTags,
  NormalizedBillingRow,
  parseCostNumber,
  parseIsoOrSqlDate,
  parseOptionalDate,
} from './types';

export const focusAdapter: CsvAdapter = {
  schema: 'focus',
  sourceCostField: 'BilledCost',

  normalizeRow(raw: Record<string, string>): NormalizedBillingRow {
    const cost = parseCostNumber(cleanCsvValue(raw['BilledCost']), 'BilledCost');
    const currency = cleanCsvValue(raw['BillingCurrency']).toUpperCase();
    if (!currency) {
      throw new Error('Missing BillingCurrency');
    }

    const service = cleanCsvValue(raw['ServiceName']);
    if (!service) {
      throw new Error('Missing ServiceName');
    }

    const usageDate = parseIsoOrSqlDate(
      cleanCsvValue(raw['ChargePeriodStart']),
      'ChargePeriodStart'
    );
    const periodStart = parseOptionalDate(cleanCsvValue(raw['BillingPeriodStart']));
    const periodEnd = parseOptionalDate(cleanCsvValue(raw['BillingPeriodEnd']));

    const resourceId = cleanCsvValue(raw['ResourceId']);
    const chargeDescription = cleanCsvValue(raw['ChargeDescription']);
    const chargeCategory = cleanCsvValue(raw['ChargeCategory']);
    const consumedUnit = cleanCsvValue(raw['ConsumedUnit']);
    const serviceCategory = cleanCsvValue(raw['ServiceCategory']);
    const usageType = consumedUnit || serviceCategory || chargeCategory || '';
    const region = cleanCsvValue(raw['RegionName']) || cleanCsvValue(raw['RegionId']);
    const provider = cleanCsvValue(raw['ProviderName']);

    const { tags, project, environment, businessUnit } = extractNormalizedTags(
      cleanCsvValue(raw['Tags'])
    );

    const sourceId = cleanCsvValue(raw['Id']);
    const hasStableId = sourceId.length > 0;
    const baseDedupeKey = hasStableId
      ? `focus:id:${sourceId}`
      : 'focus:fp:' +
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
              cleanCsvValue(raw['SubAccountId']),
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
      provider,
      chargeCategory,
      chargeDescription,
      tags,
      baseDedupeKey,
      hasStableId,
    };
  },
};

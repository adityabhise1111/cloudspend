import { getCachedJson, getUserCacheVersion, setCachedJson } from '../lib/redis';
import { BillingRecordModel } from '../model/billingRecord.model';
import { resolveAnalysisPeriod } from '../utils/datePeriod';

export type AnalyticsGroupBy = 'service' | 'project' | 'environment' | 'day';

export interface CurrencyTotal {
  currency: string;
  currentTotal: number;
  previousTotal: number;
  percentageChange: number | null;
}

export interface GroupedSpendItem {
  key: string;
  currency: string;
  totalCost: number;
  recordCount: number;
  percentageOfTotal: number;
}

export interface DailySpendItem {
  date: string;
  currency: string;
  totalCost: number;
  recordCount: number;
}

export interface AnalyticsSummaryResult {
  hasData: boolean;
  period: {
    from: string;
    to: string;
    previousFrom: string;
    previousTo: string;
    latestDatasetDate: string | null;
  } | null;
  currency: string | null;
  availableCurrencies: string[];
  totalSpending: number;
  currentPeriodTotal: number;
  previousPeriodTotal: number;
  percentageChange: number | null;
  currencyTotals: CurrencyTotal[];
  groupedSpending: GroupedSpendItem[];
  dailySpending: DailySpendItem[];
}

function roundCurrency(value: number): number {
  return Number(value.toFixed(4));
}

function calcPctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(2));
}

export async function getAnalyticsSummary(
  userId: string,
  options: {
    from?: string;
    to?: string;
    groupBy: AnalyticsGroupBy;
    currency?: string;
  }
): Promise<AnalyticsSummaryResult> {
  const ver = await getUserCacheVersion(userId);
  const cacheKey = `cs:v${ver}:analytics:${userId}:${options.groupBy}:${options.from || 'auto'}:${options.to || 'auto'}:${options.currency || 'auto'}`;
  const cached = await getCachedJson<AnalyticsSummaryResult>(cacheKey);
  if (cached) return cached;

  const period = await resolveAnalysisPeriod(userId, options.from, options.to);

  if (!period) {
    return {
      hasData: false,
      period: null,
      currency: null,
      availableCurrencies: [],
      totalSpending: 0,
      currentPeriodTotal: 0,
      previousPeriodTotal: 0,
      percentageChange: null,
      currencyTotals: [],
      groupedSpending: [],
      dailySpending: [],
    };
  }

  const requestedCurrency = options.currency?.toUpperCase();

  const [currentCurrencyAgg, previousCurrencyAgg] = await Promise.all([
    BillingRecordModel.aggregate<{ _id: string; total: number; count: number }>([
      { $match: { userId, usageDate: { $gte: period.from, $lte: period.to } } },
      { $group: { _id: '$currency', total: { $sum: '$cost' }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]),
    BillingRecordModel.aggregate<{ _id: string; total: number }>([
      { $match: { userId, usageDate: { $gte: period.previousFrom, $lte: period.previousTo } } },
      { $group: { _id: '$currency', total: { $sum: '$cost' } } },
    ]),
  ]);

  const prevMap = new Map<string, number>();
  for (const row of previousCurrencyAgg) prevMap.set(row._id, row.total);

  const availableCurrencies = Array.from(
    new Set([...currentCurrencyAgg.map((c) => c._id), ...previousCurrencyAgg.map((c) => c._id)])
  );

  const primaryCurrency =
    (requestedCurrency && availableCurrencies.includes(requestedCurrency)
      ? requestedCurrency
      : currentCurrencyAgg[0]?._id || availableCurrencies[0]) || null;

  const currencyTotals: CurrencyTotal[] = availableCurrencies.map((curr) => {
    const curRow = currentCurrencyAgg.find((c) => c._id === curr);
    const currentTotal = roundCurrency(curRow?.total ?? 0);
    const previousTotal = roundCurrency(prevMap.get(curr) ?? 0);
    return {
      currency: curr,
      currentTotal,
      previousTotal,
      percentageChange: calcPctChange(currentTotal, previousTotal),
    };
  });

  const primaryTotals = currencyTotals.find((c) => c.currency === primaryCurrency);
  const currentPeriodTotal = primaryTotals?.currentTotal ?? 0;
  const previousPeriodTotal = primaryTotals?.previousTotal ?? 0;
  const percentageChange = primaryTotals?.percentageChange ?? null;

  const groupFieldExpr =
    options.groupBy === 'day'
      ? { $dateToString: { format: '%Y-%m-%d', date: '$usageDate', timezone: 'UTC' } }
      : `$${options.groupBy}`;

  const baseMatch: Record<string, unknown> = {
    userId,
    usageDate: { $gte: period.from, $lte: period.to },
  };
  if (primaryCurrency) baseMatch.currency = primaryCurrency;

  const [groupedRaw, dailyRaw] = await Promise.all([
    BillingRecordModel.aggregate<{ _id: { key: string; currency: string }; totalCost: number; recordCount: number }>([
      { $match: baseMatch },
      { $group: { _id: { key: groupFieldExpr, currency: '$currency' }, totalCost: { $sum: '$cost' }, recordCount: { $sum: 1 } } },
      { $sort: options.groupBy === 'day' ? { '_id.key': 1 } : { totalCost: -1, '_id.key': 1 } },
    ]),
    BillingRecordModel.aggregate<{ _id: { date: string; currency: string }; totalCost: number; recordCount: number }>([
      { $match: baseMatch },
      {
        $group: {
          _id: {
            date: { $dateToString: { format: '%Y-%m-%d', date: '$usageDate', timezone: 'UTC' } },
            currency: '$currency',
          },
          totalCost: { $sum: '$cost' },
          recordCount: { $sum: 1 },
        },
      },
      { $sort: { '_id.date': 1 } },
    ]),
  ]);

  const absTotal = Math.abs(currentPeriodTotal);
  const groupedSpending: GroupedSpendItem[] = groupedRaw.map((item) => {
    const cost = roundCurrency(item.totalCost);
    return {
      key: item._id.key || 'Untagged',
      currency: item._id.currency,
      totalCost: cost,
      recordCount: item.recordCount,
      percentageOfTotal: absTotal > 0 ? Number(((cost / absTotal) * 100).toFixed(2)) : 0,
    };
  });

  const dailySpending: DailySpendItem[] = dailyRaw.map((item) => ({
    date: item._id.date,
    currency: item._id.currency,
    totalCost: roundCurrency(item.totalCost),
    recordCount: item.recordCount,
  }));

  const result: AnalyticsSummaryResult = {
    hasData: true,
    period: {
      from: period.from.toISOString(),
      to: period.to.toISOString(),
      previousFrom: period.previousFrom.toISOString(),
      previousTo: period.previousTo.toISOString(),
      latestDatasetDate: period.latestDatasetDate ? period.latestDatasetDate.toISOString() : null,
    },
    currency: primaryCurrency,
    availableCurrencies,
    totalSpending: currentPeriodTotal,
    currentPeriodTotal,
    previousPeriodTotal,
    percentageChange,
    currencyTotals,
    groupedSpending,
    dailySpending,
  };

  await setCachedJson(cacheKey, result, 300);
  return result;
}

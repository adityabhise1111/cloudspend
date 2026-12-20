import { getCachedJson, getUserCacheVersion, setCachedJson } from '../lib/redis';
import { BillingRecordModel } from '../model/billingRecord.model';
import { AppError } from '../utils/apiResponse';
import { resolveAnalysisPeriod } from '../utils/datePeriod';

export type CostDriverGroupBy =
  | 'service'
  | 'resourceId'
  | 'project'
  | 'environment'
  | 'region'
  | 'provider';

export type CostDriverClassification =
  | 'increased'
  | 'decreased'
  | 'unchanged'
  | 'newly_observed'
  | 'no_longer_observed';

export interface CostDriverItem {
  name: string;
  previousCost: number;
  currentCost: number;
  difference: number;
  percentageChange: number | null;
  contributionPercentage: number | null;
  classification: CostDriverClassification;
}

export interface CostDriversQuery {
  startDate?: string;
  endDate?: string;
  comparisonStartDate?: string;
  comparisonEndDate?: string;
  currency?: string;
  groupBy: CostDriverGroupBy;
  service?: string;
  project?: string;
  environment?: string;
  provider?: string;
  region?: string;
}

export interface CostDriversResult {
  hasData: boolean;
  insufficientHistory: boolean;
  currency: string | null;
  availableCurrencies: string[];
  groupBy: CostDriverGroupBy;
  period: {
    currentFrom: string;
    currentTo: string;
    previousFrom: string;
    previousTo: string;
  } | null;
  summary: {
    previousCost: number;
    currentCost: number;
    difference: number;
    percentageChange: number | null;
  };
  drivers: CostDriverItem[];
}

function round4(n: number): number {
  return Number(n.toFixed(4));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function classifyChange(previousCost: number, currentCost: number, difference: number): CostDriverClassification {
  if (previousCost === 0 && currentCost !== 0) return 'newly_observed';
  if (currentCost === 0 && previousCost !== 0) return 'no_longer_observed';
  if (difference > 0.0001) return 'increased';
  if (difference < -0.0001) return 'decreased';
  return 'unchanged';
}

export function computeCostDriversFromMaps(
  previousMap: Map<string, number>,
  currentMap: Map<string, number>
): {
  summary: CostDriversResult['summary'];
  drivers: CostDriverItem[];
} {
  const keys = new Set([...previousMap.keys(), ...currentMap.keys()]);

  let totalPrevious = 0;
  let totalCurrent = 0;

  for (const v of previousMap.values()) totalPrevious += v;
  for (const v of currentMap.values()) totalCurrent += v;

  const overallDiff = totalCurrent - totalPrevious;
  const overallPct =
    totalPrevious !== 0 ? round2((overallDiff / Math.abs(totalPrevious)) * 100) : null;

  const drivers: CostDriverItem[] = [];
  for (const key of keys) {
    const prev = round4(previousMap.get(key) ?? 0);
    const curr = round4(currentMap.get(key) ?? 0);
    const diff = round4(curr - prev);

    const pctChange = prev !== 0 ? round2((diff / Math.abs(prev)) * 100) : null;
    const contribPct =
      Math.abs(overallDiff) > 0.00001 ? round2((diff / overallDiff) * 100) : null;

    drivers.push({
      name: key,
      previousCost: prev,
      currentCost: curr,
      difference: diff,
      percentageChange: pctChange,
      contributionPercentage: contribPct,
      classification: classifyChange(prev, curr, diff),
    });
  }

  drivers.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));

  return {
    summary: {
      previousCost: round4(totalPrevious),
      currentCost: round4(totalCurrent),
      difference: round4(overallDiff),
      percentageChange: overallPct,
    },
    drivers,
  };
}

function parseCompDate(value: string, isEnd: boolean): Date {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T${isEnd ? '23:59:59.999' : '00:00:00.000'}Z`);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'INVALID_DATE', `Invalid comparison date: ${value}`);
  }
  return parsed;
}

export async function getCostDriversForUser(
  userId: string,
  query: CostDriversQuery
): Promise<CostDriversResult> {
  const ver = await getUserCacheVersion(userId);
  const cacheKey = `cs:v${ver}:drivers:${userId}:${JSON.stringify(query)}`;
  const cached = await getCachedJson<CostDriversResult>(cacheKey);
  if (cached) return cached;

  const period = await resolveAnalysisPeriod(userId, query.startDate, query.endDate);
  if (!period) {
    return {
      hasData: false,
      insufficientHistory: true,
      currency: null,
      availableCurrencies: [],
      groupBy: query.groupBy,
      period: null,
      summary: { previousCost: 0, currentCost: 0, difference: 0, percentageChange: null },
      drivers: [],
    };
  }

  let previousFrom = period.previousFrom;
  let previousTo = period.previousTo;

  if (query.comparisonStartDate && query.comparisonEndDate) {
    previousFrom = parseCompDate(query.comparisonStartDate, false);
    previousTo = parseCompDate(query.comparisonEndDate, true);
    if (previousFrom > previousTo) {
      throw new AppError(
        400,
        'INVALID_DATE_RANGE',
        'comparisonStartDate must be before or equal to comparisonEndDate'
      );
    }
  }

  const scopeFilter: Record<string, unknown> = { userId };
  if (query.service) scopeFilter.service = query.service;
  if (query.project) scopeFilter.project = query.project;
  if (query.environment) scopeFilter.environment = query.environment;
  if (query.provider) scopeFilter.provider = query.provider;
  if (query.region) scopeFilter.region = query.region;

  const currencyAgg = await BillingRecordModel.aggregate<{ _id: string; count: number }>([
    {
      $match: {
        ...scopeFilter,
        usageDate: { $gte: period.from, $lte: period.to },
      },
    },
    { $group: { _id: '$currency', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
  ]);

  const availableCurrencies = currencyAgg.map((c) => c._id);
  const requestedCurr = query.currency?.toUpperCase();
  const activeCurrency =
    (requestedCurr && availableCurrencies.includes(requestedCurr)
      ? requestedCurr
      : availableCurrencies[0]) || null;

  if (!activeCurrency) {
    return {
      hasData: false,
      insufficientHistory: true,
      currency: null,
      availableCurrencies: [],
      groupBy: query.groupBy,
      period: {
        currentFrom: period.from.toISOString(),
        currentTo: period.to.toISOString(),
        previousFrom: previousFrom.toISOString(),
        previousTo: previousTo.toISOString(),
      },
      summary: { previousCost: 0, currentCost: 0, difference: 0, percentageChange: null },
      drivers: [],
    };
  }

  const [currentAgg, previousAgg] = await Promise.all([
    BillingRecordModel.aggregate<{ _id: string; totalCost: number }>([
      {
        $match: {
          ...scopeFilter,
          currency: activeCurrency,
          usageDate: { $gte: period.from, $lte: period.to },
        },
      },
      { $group: { _id: `$${query.groupBy}`, totalCost: { $sum: '$cost' } } },
    ]),
    BillingRecordModel.aggregate<{ _id: string; totalCost: number }>([
      {
        $match: {
          ...scopeFilter,
          currency: activeCurrency,
          usageDate: { $gte: previousFrom, $lte: previousTo },
        },
      },
      { $group: { _id: `$${query.groupBy}`, totalCost: { $sum: '$cost' } } },
    ]),
  ]);

  const fallbackLabel =
    query.groupBy === 'resourceId'
      ? 'Unknown Resource'
      : query.groupBy === 'project' || query.groupBy === 'environment'
      ? 'Untagged'
      : 'Unspecified';

  const currentMap = new Map<string, number>();
  for (const row of currentAgg) {
    const key = row._id && String(row._id).trim() ? String(row._id).trim() : fallbackLabel;
    currentMap.set(key, (currentMap.get(key) ?? 0) + row.totalCost);
  }

  const previousMap = new Map<string, number>();
  for (const row of previousAgg) {
    const key = row._id && String(row._id).trim() ? String(row._id).trim() : fallbackLabel;
    previousMap.set(key, (previousMap.get(key) ?? 0) + row.totalCost);
  }

  const insufficientHistory = previousAgg.length === 0;
  const { summary, drivers } = computeCostDriversFromMaps(previousMap, currentMap);

  const result: CostDriversResult = {
    hasData: currentAgg.length > 0 || previousAgg.length > 0,
    insufficientHistory,
    currency: activeCurrency,
    availableCurrencies,
    groupBy: query.groupBy,
    period: {
      currentFrom: period.from.toISOString(),
      currentTo: period.to.toISOString(),
      previousFrom: previousFrom.toISOString(),
      previousTo: previousTo.toISOString(),
    },
    summary,
    drivers,
  };

  await setCachedJson(cacheKey, result, 300);
  return result;
}

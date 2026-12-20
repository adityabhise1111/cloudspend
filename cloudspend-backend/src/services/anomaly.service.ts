import { getCachedJson, getUserCacheVersion, setCachedJson } from '../lib/redis';
import { BillingRecordModel } from '../model/billingRecord.model';
import { resolveAnalysisPeriod } from '../utils/datePeriod';

export type AnomalySeverity = 'low' | 'medium' | 'high';

export interface DailyServiceSpendPoint {
  service: string;
  currency: string;
  date: string;
  totalCost: number;
  recordCount: number;
}

export interface DetectedAnomalyCore {
  service: string;
  currency: string;
  date: string;
  actualCost: number;
  baselineCost: number;
  mad: number;
  additionalCost: number;
  percentageIncrease: number | null;
  ratio: number | null;
  observedHistoricalDays: number;
  severity: AnomalySeverity;
}

export interface SupportingRecordItem {
  id: string;
  usageDate: string;
  resourceId: string;
  usageType: string;
  project: string;
  environment: string;
  region: string;
  cost: number;
  currency: string;
  chargeDescription: string;
}

export interface AnomalyItem extends DetectedAnomalyCore {
  supportingRecords: SupportingRecordItem[];
}

export interface AnomaliesResponse {
  hasData: boolean;
  period: {
    from: string;
    to: string;
    excludedLatestDate: string | null;
  } | null;
  anomalies: AnomalyItem[];
  insufficientHistoryInfo: {
    evaluationsSkipped: number;
    minObservedHistoricalDays: number;
    historicalWindowDays: number;
  };
}

export const DEFAULT_ANOMALY_CONFIG = {
  historicalWindowDays: 14,
  minObservedHistoricalDays: 7,
  anomalyRatio: 1.5,
  minAdditionalCost: 5,
  madMultiplier: 2,
};

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function computeMad(values: number[], medianValue?: number): number {
  if (values.length === 0) return 0;
  const med = medianValue ?? computeMedian(values);
  return computeMedian(values.map((v) => Math.abs(v - med)));
}

function parseUtcDayMs(dayStr: string): number {
  return Date.parse(`${dayStr}T00:00:00.000Z`);
}

function round4(n: number): number {
  return Number(n.toFixed(4));
}

function classifySeverity(actualCost: number, effectiveBaseline: number, additionalCost: number): AnomalySeverity {
  if (additionalCost >= 50 || (effectiveBaseline > 0 && actualCost >= effectiveBaseline * 3)) return 'high';
  if (additionalCost >= 20 || (effectiveBaseline > 0 && actualCost >= effectiveBaseline * 2)) return 'medium';
  return 'low';
}

export function detectAnomaliesFromSeries(
  points: DailyServiceSpendPoint[],
  options: {
    latestDatasetDate: string | null;
    fromDate?: string;
    toDate?: string;
    config?: Partial<typeof DEFAULT_ANOMALY_CONFIG>;
  }
) {
  const cfg = { ...DEFAULT_ANOMALY_CONFIG, ...options.config };
  if (points.length === 0) {
    return { anomalies: [] as DetectedAnomalyCore[], insufficientHistoryEvaluations: 0, excludedLatestDate: options.latestDatasetDate };
  }

  const byServiceCurrency = new Map<string, DailyServiceSpendPoint[]>();
  for (const pt of points) {
    const key = `${pt.service}|||${pt.currency}`;
    const list = byServiceCurrency.get(key) || [];
    list.push(pt);
    byServiceCurrency.set(key, list);
  }

  const anomalies: DetectedAnomalyCore[] = [];
  let insufficientHistoryEvaluations = 0;
  const fromMs = options.fromDate ? parseUtcDayMs(options.fromDate) : null;
  const toMs = options.toDate ? parseUtcDayMs(options.toDate) : null;
  const dayMs = 24 * 60 * 60 * 1000;

  for (const series of byServiceCurrency.values()) {
    const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));

    for (let i = 0; i < sorted.length; i++) {
      const target = sorted[i];
      if (options.latestDatasetDate && target.date === options.latestDatasetDate) continue;

      const targetMs = parseUtcDayMs(target.date);
      if (fromMs !== null && targetMs < fromMs) continue;
      if (toMs !== null && targetMs > toMs) continue;

      const windowStartMs = targetMs - cfg.historicalWindowDays * dayMs;
      const historicalCosts: number[] = [];
      for (let j = i - 1; j >= 0; j--) {
        const prevMs = parseUtcDayMs(sorted[j].date);
        if (prevMs < windowStartMs) break;
        if (prevMs < targetMs) historicalCosts.push(sorted[j].totalCost);
      }

      if (historicalCosts.length < cfg.minObservedHistoricalDays) {
        insufficientHistoryEvaluations += 1;
        continue;
      }
      if (target.totalCost <= 0) continue;

      const rawMedian = computeMedian(historicalCosts);
      const mad = computeMad(historicalCosts, rawMedian);
      const effectiveBaseline = Math.max(0, rawMedian);
      const additionalCost = target.totalCost - effectiveBaseline;
      if (additionalCost < cfg.minAdditionalCost) continue;

      const robustThreshold =
        effectiveBaseline > 0
          ? Math.max(effectiveBaseline * cfg.anomalyRatio, effectiveBaseline + cfg.madMultiplier * mad)
          : cfg.minAdditionalCost;

      if (target.totalCost >= robustThreshold) {
        anomalies.push({
          service: target.service,
          currency: target.currency,
          date: target.date,
          actualCost: round4(target.totalCost),
          baselineCost: round4(rawMedian),
          mad: round4(mad),
          additionalCost: round4(additionalCost),
          percentageIncrease:
            effectiveBaseline > 0 ? Number((((target.totalCost - effectiveBaseline) / effectiveBaseline) * 100).toFixed(2)) : null,
          ratio: effectiveBaseline > 0 ? Number((target.totalCost / effectiveBaseline).toFixed(2)) : null,
          observedHistoricalDays: historicalCosts.length,
          severity: classifySeverity(target.totalCost, effectiveBaseline, additionalCost),
        });
      }
    }
  }

  anomalies.sort((a, b) => (b.additionalCost !== a.additionalCost ? b.additionalCost - a.additionalCost : b.date.localeCompare(a.date)));
  return { anomalies, insufficientHistoryEvaluations, excludedLatestDate: options.latestDatasetDate };
}

export async function getAnomaliesForUser(
  userId: string,
  options: { from?: string; to?: string }
): Promise<AnomaliesResponse> {
  const ver = await getUserCacheVersion(userId);
  const cacheKey = `cs:v${ver}:anomalies:${userId}:${options.from || 'auto'}:${options.to || 'auto'}`;
  const cached = await getCachedJson<AnomaliesResponse>(cacheKey);
  if (cached) return cached;

  const period = await resolveAnalysisPeriod(userId, options.from, options.to);
  if (!period) {
    return {
      hasData: false,
      period: null,
      anomalies: [],
      insufficientHistoryInfo: { evaluationsSkipped: 0, minObservedHistoricalDays: 7, historicalWindowDays: 14 },
    };
  }

  const historyLookbackStart = new Date(period.from.getTime() - 14 * 24 * 60 * 60 * 1000);
  const dailyAgg = await BillingRecordModel.aggregate<{
    _id: { service: string; currency: string; date: string };
    totalCost: number;
    recordCount: number;
  }>([
    { $match: { userId, usageDate: { $gte: historyLookbackStart, $lte: period.to } } },
    {
      $group: {
        _id: {
          service: '$service',
          currency: '$currency',
          date: { $dateToString: { format: '%Y-%m-%d', date: '$usageDate', timezone: 'UTC' } },
        },
        totalCost: { $sum: '$cost' },
        recordCount: { $sum: 1 },
      },
    },
    { $sort: { '_id.date': 1 } },
  ]);

  const points: DailyServiceSpendPoint[] = dailyAgg.map((row) => ({
    service: row._id.service,
    currency: row._id.currency,
    date: row._id.date,
    totalCost: row.totalCost,
    recordCount: row.recordCount,
  }));

  const latestDatasetDay = period.latestDatasetDate ? period.latestDatasetDate.toISOString().slice(0, 10) : null;
  const detection = detectAnomaliesFromSeries(points, {
    latestDatasetDate: latestDatasetDay,
    fromDate: period.from.toISOString().slice(0, 10),
    toDate: period.to.toISOString().slice(0, 10),
  });

  const anomaliesWithEvidence: AnomalyItem[] = await Promise.all(
    detection.anomalies.map(async (anomaly) => {
      const dayStart = new Date(`${anomaly.date}T00:00:00.000Z`);
      const dayEnd = new Date(`${anomaly.date}T23:59:59.999Z`);
      const records = await BillingRecordModel.find({
        userId,
        service: anomaly.service,
        currency: anomaly.currency,
        usageDate: { $gte: dayStart, $lte: dayEnd },
      })
        .sort({ cost: -1 })
        .limit(10)
        .lean();

      return {
        ...anomaly,
        supportingRecords: records.map((r) => ({
          id: r._id.toString(),
          usageDate: new Date(r.usageDate).toISOString(),
          resourceId: r.resourceId,
          usageType: r.usageType,
          project: r.project,
          environment: r.environment,
          region: r.region,
          cost: Number(r.cost.toFixed(4)),
          currency: r.currency,
          chargeDescription: r.chargeDescription,
        })),
      };
    })
  );

  const result: AnomaliesResponse = {
    hasData: true,
    period: { from: period.from.toISOString(), to: period.to.toISOString(), excludedLatestDate: latestDatasetDay },
    anomalies: anomaliesWithEvidence,
    insufficientHistoryInfo: {
      evaluationsSkipped: detection.insufficientHistoryEvaluations,
      minObservedHistoricalDays: 7,
      historicalWindowDays: 14,
    },
  };

  await setCachedJson(cacheKey, result, 300);
  return result;
}

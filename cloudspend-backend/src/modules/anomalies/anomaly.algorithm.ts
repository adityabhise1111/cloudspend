export type AnomalySeverity = 'low' | 'medium' | 'high';

export interface DailyServiceSpendPoint {
  service: string;
  currency: string;
  date: string; // YYYY-MM-DD (UTC)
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

export interface AnomalyDetectionOutput {
  anomalies: DetectedAnomalyCore[];
  insufficientHistoryEvaluations: number;
  excludedLatestDate: string | null;
}

export interface AnomalyAlgorithmConfig {
  historicalWindowDays: number;
  minObservedHistoricalDays: number;
  anomalyRatio: number;
  minAdditionalCost: number;
  madMultiplier: number;
}

export const DEFAULT_ANOMALY_CONFIG: AnomalyAlgorithmConfig = {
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
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function computeMad(values: number[], medianValue?: number): number {
  if (values.length === 0) return 0;
  const med = medianValue ?? computeMedian(values);
  const deviations = values.map((v) => Math.abs(v - med));
  return computeMedian(deviations);
}

function parseUtcDayMs(dayStr: string): number {
  return Date.parse(`${dayStr}T00:00:00.000Z`);
}

function round4(n: number): number {
  return Number(n.toFixed(4));
}

function classifySeverity(
  actualCost: number,
  effectiveBaseline: number,
  additionalCost: number
): AnomalySeverity {
  if (additionalCost >= 50 || (effectiveBaseline > 0 && actualCost >= effectiveBaseline * 3)) {
    return 'high';
  }
  if (additionalCost >= 20 || (effectiveBaseline > 0 && actualCost >= effectiveBaseline * 2)) {
    return 'medium';
  }
  return 'low';
}

export function detectAnomaliesFromSeries(
  points: DailyServiceSpendPoint[],
  options: {
    latestDatasetDate: string | null;
    fromDate?: string;
    toDate?: string;
    config?: Partial<AnomalyAlgorithmConfig>;
  }
): AnomalyDetectionOutput {
  const cfg: AnomalyAlgorithmConfig = {
    ...DEFAULT_ANOMALY_CONFIG,
    ...options.config,
  };

  if (points.length === 0) {
    return {
      anomalies: [],
      insufficientHistoryEvaluations: 0,
      excludedLatestDate: options.latestDatasetDate,
    };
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

  for (const [, series] of byServiceCurrency.entries()) {
    const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));

    for (let i = 0; i < sorted.length; i++) {
      const target = sorted[i];

      if (options.latestDatasetDate && target.date === options.latestDatasetDate) {
        continue;
      }

      const targetMs = parseUtcDayMs(target.date);
      if (fromMs !== null && targetMs < fromMs) continue;
      if (toMs !== null && targetMs > toMs) continue;

      const windowStartMs = targetMs - cfg.historicalWindowDays * dayMs;
      const historicalCosts: number[] = [];

      for (let j = i - 1; j >= 0; j--) {
        const prev = sorted[j];
        const prevMs = parseUtcDayMs(prev.date);
        if (prevMs < windowStartMs) break;
        if (prevMs < targetMs) {
          historicalCosts.push(prev.totalCost);
        }
      }

      if (historicalCosts.length < cfg.minObservedHistoricalDays) {
        insufficientHistoryEvaluations += 1;
        continue;
      }

      if (target.totalCost <= 0) {
        continue;
      }

      const rawMedian = computeMedian(historicalCosts);
      const mad = computeMad(historicalCosts, rawMedian);
      const effectiveBaseline = Math.max(0, rawMedian);
      const additionalCost = target.totalCost - effectiveBaseline;

      if (additionalCost < cfg.minAdditionalCost) {
        continue;
      }

      const robustThreshold =
        effectiveBaseline > 0
          ? Math.max(
              effectiveBaseline * cfg.anomalyRatio,
              effectiveBaseline + cfg.madMultiplier * mad
            )
          : cfg.minAdditionalCost;

      if (target.totalCost >= robustThreshold) {
        const ratio =
          effectiveBaseline > 0 ? Number((target.totalCost / effectiveBaseline).toFixed(2)) : null;
        const percentageIncrease =
          effectiveBaseline > 0
            ? Number((((target.totalCost - effectiveBaseline) / effectiveBaseline) * 100).toFixed(2))
            : null;

        anomalies.push({
          service: target.service,
          currency: target.currency,
          date: target.date,
          actualCost: round4(target.totalCost),
          baselineCost: round4(rawMedian),
          mad: round4(mad),
          additionalCost: round4(additionalCost),
          percentageIncrease,
          ratio,
          observedHistoricalDays: historicalCosts.length,
          severity: classifySeverity(target.totalCost, effectiveBaseline, additionalCost),
        });
      }
    }
  }

  anomalies.sort((a, b) => {
    if (b.additionalCost !== a.additionalCost) return b.additionalCost - a.additionalCost;
    return b.date.localeCompare(a.date);
  });

  return {
    anomalies,
    insufficientHistoryEvaluations,
    excludedLatestDate: options.latestDatasetDate,
  };
}

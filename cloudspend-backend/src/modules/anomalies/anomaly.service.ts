import { BillingRecordModel } from '../../models/BillingRecord';
import { resolveAnalysisPeriod } from '../../utils/datePeriod';
import {
  DailyServiceSpendPoint,
  DetectedAnomalyCore,
  detectAnomaliesFromSeries,
} from './anomaly.algorithm';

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

function toUtcDayString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getAnomaliesForUser(
  userId: string,
  options: { from?: string; to?: string }
): Promise<AnomaliesResponse> {
  const period = await resolveAnalysisPeriod(userId, options.from, options.to);

  if (!period) {
    return {
      hasData: false,
      period: null,
      anomalies: [],
      insufficientHistoryInfo: {
        evaluationsSkipped: 0,
        minObservedHistoricalDays: 7,
        historicalWindowDays: 14,
      },
    };
  }

  // Query 14 extra days before `period.from` so historical baseline window is populated
  const historyLookbackStart = new Date(period.from.getTime() - 14 * 24 * 60 * 60 * 1000);

  const dailyAgg = await BillingRecordModel.aggregate<{
    _id: { service: string; currency: string; date: string };
    totalCost: number;
    recordCount: number;
  }>([
    {
      $match: {
        userId,
        usageDate: { $gte: historyLookbackStart, $lte: period.to },
      },
    },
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

  const latestDatasetDay = period.latestDatasetDate
    ? toUtcDayString(period.latestDatasetDate)
    : null;

  const detection = detectAnomaliesFromSeries(points, {
    latestDatasetDate: latestDatasetDay,
    fromDate: toUtcDayString(period.from),
    toDate: toUtcDayString(period.to),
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

  return {
    hasData: true,
    period: {
      from: period.from.toISOString(),
      to: period.to.toISOString(),
      excludedLatestDate: latestDatasetDay,
    },
    anomalies: anomaliesWithEvidence,
    insufficientHistoryInfo: {
      evaluationsSkipped: detection.insufficientHistoryEvaluations,
      minObservedHistoricalDays: 7,
      historicalWindowDays: 14,
    },
  };
}

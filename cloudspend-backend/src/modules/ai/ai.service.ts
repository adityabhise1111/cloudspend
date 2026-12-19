import { BillingRecordModel } from '../../models/BillingRecord';
import { AppError } from '../../utils/apiResponse';
import { getAnalyticsSummary } from '../../services/analytics.service';
import {
  computeMad,
  computeMedian,
} from '../anomalies/anomaly.algorithm';
import { getAnomaliesForUser, SupportingRecordItem } from '../anomalies/anomaly.service';
import { generateOpenAiCompatibleCompletion } from './providers/openaiCompatible';

export type PresetQuestionType =
  | 'top_service'
  | 'month_comparison'
  | 'environment_spend'
  | 'project_spend'
  | 'biggest_concern'
  | 'spend_increase';

export interface ExplainAnomalyInput {
  service: string;
  date: string;
  currency: string;
}

export interface ExplainAnomalyResult {
  service: string;
  date: string;
  currency: string;
  explanation: string;
  usedFallback: boolean;
  provider: string;
  metrics: {
    actualCost: number;
    baselineCost: number;
    mad: number;
    additionalCost: number;
    percentageIncrease: number | null;
    observedHistoricalDays: number;
    isAnomaly: boolean;
  };
  supportingRecords: SupportingRecordItem[];
}

export interface AskQuestionResult {
  questionType: PresetQuestionType;
  answer: string;
  usedFallback: boolean;
  provider: string;
  supportingData: Record<string, unknown>;
}

const SYSTEM_PROMPT = [
  'You are CloudSpend AI, a concise cloud-finance analyst.',
  'You ONLY summarize and explain the verified numerical metrics provided to you.',
  'Never invent numbers, dates, services, or resources.',
  'Clearly distinguish between verified facts from the metrics and possible general causes to investigate.',
  'Keep responses to 2-4 clear sentences.',
].join(' ');

function buildFallbackAnomalyExplanation(
  service: string,
  date: string,
  currency: string,
  metrics: ExplainAnomalyResult['metrics'],
  supportingRecords: SupportingRecordItem[]
): string {
  const pctText =
    metrics.percentageIncrease !== null
      ? ` (+${metrics.percentageIncrease.toFixed(1)}%)`
      : '';
  const topRegions = Array.from(
    new Set(supportingRecords.map((r) => r.region).filter(Boolean))
  ).slice(0, 3);
  const topEnvs = Array.from(
    new Set(supportingRecords.map((r) => r.environment).filter(Boolean))
  ).slice(0, 3);

  const factPart = `${service} spending on ${date} reached ${metrics.actualCost.toFixed(2)} ${currency}, which is ${metrics.additionalCost.toFixed(2)} ${currency}${pctText} above its 14-day median baseline of ${metrics.baselineCost.toFixed(2)} ${currency} (observed across ${metrics.observedHistoricalDays} historical days).`;

  const contextParts: string[] = [];
  if (topEnvs.length > 0) contextParts.push(`environments: ${topEnvs.join(', ')}`);
  if (topRegions.length > 0) contextParts.push(`regions: ${topRegions.join(', ')}`);

  const investigationPart =
    contextParts.length > 0
      ? `Supporting records for this date are associated with ${contextParts.join(' and ')}. Investigate the top usage records and recent workload or configuration changes in those areas.`
      : 'Investigate the associated usage records, resource IDs, and recent workload changes for this service.';

  return `${factPart} ${investigationPart}`;
}

export async function explainAnomaly(
  userId: string,
  input: ExplainAnomalyInput
): Promise<ExplainAnomalyResult> {
  const dayMatch = /^\d{4}-\d{2}-\d{2}$/.test(input.date);
  if (!dayMatch) {
    throw new AppError(400, 'INVALID_DATE', 'date must be in YYYY-MM-DD format');
  }

  const currency = input.currency.toUpperCase();
  const targetStart = new Date(`${input.date}T00:00:00.000Z`);
  const targetEnd = new Date(`${input.date}T23:59:59.999Z`);
  const historyStart = new Date(targetStart.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [dailyAgg, records] = await Promise.all([
    BillingRecordModel.aggregate<{ _id: string; totalCost: number }>([
      {
        $match: {
          userId,
          service: input.service,
          currency,
          usageDate: { $gte: historyStart, $lte: targetEnd },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$usageDate', timezone: 'UTC' } },
          totalCost: { $sum: '$cost' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    BillingRecordModel.find({
      userId,
      service: input.service,
      currency,
      usageDate: { $gte: targetStart, $lte: targetEnd },
    })
      .sort({ cost: -1 })
      .limit(10)
      .lean(),
  ]);

  const targetRow = dailyAgg.find((d) => d._id === input.date);
  const actualCost = Number((targetRow?.totalCost ?? 0).toFixed(4));
  const historicalValues = dailyAgg
    .filter((d) => d._id < input.date)
    .map((d) => d.totalCost);

  const baselineCost = Number(computeMedian(historicalValues).toFixed(4));
  const mad = Number(computeMad(historicalValues, baselineCost).toFixed(4));
  const effectiveBaseline = Math.max(0, baselineCost);
  const additionalCost = Number((actualCost - effectiveBaseline).toFixed(4));
  const percentageIncrease =
    effectiveBaseline > 0
      ? Number((((actualCost - effectiveBaseline) / effectiveBaseline) * 100).toFixed(2))
      : null;

  const isAnomaly =
    historicalValues.length >= 7 &&
    actualCost > 0 &&
    additionalCost >= 5 &&
    actualCost >=
      (effectiveBaseline > 0
        ? Math.max(effectiveBaseline * 1.5, effectiveBaseline + 2 * mad)
        : 5);

  const metrics = {
    actualCost,
    baselineCost,
    mad,
    additionalCost,
    percentageIncrease,
    observedHistoricalDays: historicalValues.length,
    isAnomaly,
  };

  const supportingRecords: SupportingRecordItem[] = records.map((r) => ({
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
  }));

  const prompt = JSON.stringify({
    task: 'Explain this cloud spending event based strictly on the verified metrics and supporting records.',
    service: input.service,
    date: input.date,
    currency,
    metrics,
    topSupportingRecords: supportingRecords.slice(0, 5),
  });

  const aiResult = await generateOpenAiCompatibleCompletion(SYSTEM_PROMPT, prompt);
  const explanation = aiResult
    ? aiResult.content
    : buildFallbackAnomalyExplanation(
        input.service,
        input.date,
        currency,
        metrics,
        supportingRecords
      );

  return {
    service: input.service,
    date: input.date,
    currency,
    explanation,
    usedFallback: !aiResult,
    provider: aiResult ? `${aiResult.provider}:${aiResult.model}` : 'deterministic-fallback',
    metrics,
    supportingRecords,
  };
}

export async function answerPresetQuestion(
  userId: string,
  questionType: PresetQuestionType,
  currency?: string
): Promise<AskQuestionResult> {
  let supportingData: Record<string, unknown> = {};
  let fallbackAnswer = '';

  if (questionType === 'top_service') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'service', currency });
    const top = summary.groupedSpending.slice(0, 3);
    supportingData = {
      hasData: summary.hasData,
      currency: summary.currency,
      period: summary.period,
      totalSpending: summary.totalSpending,
      topServices: top,
    };
    fallbackAnswer =
      summary.hasData && top.length > 0
        ? `Your highest-spending service in the latest billing period is ${top[0].key} at ${top[0].totalCost.toFixed(2)} ${summary.currency} (${top[0].percentageOfTotal}% of ${summary.totalSpending.toFixed(2)} ${summary.currency} total).`
        : 'No billing records are available yet. Upload a billing CSV to analyze top services.';
  } else if (questionType === 'month_comparison') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'service', currency });
    supportingData = {
      hasData: summary.hasData,
      currency: summary.currency,
      period: summary.period,
      currentPeriodTotal: summary.currentPeriodTotal,
      previousPeriodTotal: summary.previousPeriodTotal,
      percentageChange: summary.percentageChange,
    };
    if (!summary.hasData) {
      fallbackAnswer = 'No billing records are available yet for period comparison.';
    } else if (summary.previousPeriodTotal === 0) {
      fallbackAnswer = `Current period spending is ${summary.currentPeriodTotal.toFixed(2)} ${summary.currency}. There is no spending recorded in the immediately preceding period for comparison.`;
    } else {
      const direction = (summary.percentageChange ?? 0) >= 0 ? 'increased' : 'decreased';
      fallbackAnswer = `Spending ${direction} by ${Math.abs(summary.percentageChange ?? 0).toFixed(2)}% from ${summary.previousPeriodTotal.toFixed(2)} ${summary.currency} in the previous period to ${summary.currentPeriodTotal.toFixed(2)} ${summary.currency} in the current period.`;
    }
  } else if (questionType === 'environment_spend') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'environment', currency });
    supportingData = {
      hasData: summary.hasData,
      currency: summary.currency,
      period: summary.period,
      environments: summary.groupedSpending,
    };
    const top = summary.groupedSpending[0];
    fallbackAnswer =
      summary.hasData && top
        ? `Across environments, ${top.key} accounts for the largest share at ${top.totalCost.toFixed(2)} ${summary.currency} (${top.percentageOfTotal}% of total spending).`
        : 'No environment spending data is available yet.';
  } else if (questionType === 'project_spend') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'project', currency });
    supportingData = {
      hasData: summary.hasData,
      currency: summary.currency,
      period: summary.period,
      projects: summary.groupedSpending.slice(0, 5),
    };
    const top = summary.groupedSpending[0];
    fallbackAnswer =
      summary.hasData && top
        ? `Your top project by spend is ${top.key} with ${top.totalCost.toFixed(2)} ${summary.currency} (${top.percentageOfTotal}% of total spending).`
        : 'No project spending data is available yet.';
  } else if (questionType === 'biggest_concern' || questionType === 'spend_increase') {
    const [summary, anomalyRes] = await Promise.all([
      getAnalyticsSummary(userId, { groupBy: 'service', currency }),
      getAnomaliesForUser(userId, {}),
    ]);
    const topAnomaly = anomalyRes.anomalies[0];
    supportingData = {
      hasData: summary.hasData,
      currency: summary.currency,
      currentPeriodTotal: summary.currentPeriodTotal,
      previousPeriodTotal: summary.previousPeriodTotal,
      percentageChange: summary.percentageChange,
      topServices: summary.groupedSpending.slice(0, 3),
      anomaliesCount: anomalyRes.anomalies.length,
      topAnomaly: topAnomaly
        ? {
            service: topAnomaly.service,
            date: topAnomaly.date,
            actualCost: topAnomaly.actualCost,
            baselineCost: topAnomaly.baselineCost,
            additionalCost: topAnomaly.additionalCost,
            severity: topAnomaly.severity,
            currency: topAnomaly.currency,
          }
        : null,
    };

    if (!summary.hasData) {
      fallbackAnswer = 'No billing data is imported yet to evaluate spending concerns.';
    } else if (topAnomaly) {
      fallbackAnswer = `The most significant concern is a ${topAnomaly.severity}-severity spending anomaly on ${topAnomaly.service} on ${topAnomaly.date}: actual cost was ${topAnomaly.actualCost.toFixed(2)} ${topAnomaly.currency} vs. a ${topAnomaly.baselineCost.toFixed(2)} ${topAnomaly.currency} baseline (+${topAnomaly.additionalCost.toFixed(2)} ${topAnomaly.currency} additional cost).`;
    } else {
      const topSvc = summary.groupedSpending[0];
      fallbackAnswer = topSvc
        ? `No spending anomalies exceeded the detection threshold in this period. Your primary cost driver is ${topSvc.key} at ${topSvc.totalCost.toFixed(2)} ${summary.currency} (${topSvc.percentageOfTotal}% of total).`
        : 'No anomalies or significant spending increases were detected.';
    }
  }

  if (!supportingData.hasData) {
    return {
      questionType,
      answer: fallbackAnswer,
      usedFallback: true,
      provider: 'deterministic-fallback',
      supportingData,
    };
  }

  const prompt = JSON.stringify({
    questionType,
    supportingData,
  });

  const aiResult = await generateOpenAiCompatibleCompletion(SYSTEM_PROMPT, prompt);

  return {
    questionType,
    answer: aiResult ? aiResult.content : fallbackAnswer,
    usedFallback: !aiResult,
    provider: aiResult ? `${aiResult.provider}:${aiResult.model}` : 'deterministic-fallback',
    supportingData,
  };
}

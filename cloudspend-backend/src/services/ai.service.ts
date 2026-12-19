import { BillingRecordModel } from '../model/billingRecord.model';
import { getAnalyticsSummary } from './analytics.service';
import { computeMad, computeMedian, getAnomaliesForUser, SupportingRecordItem } from './anomaly.service';
import { listUserImports } from './billing.service';
import { listBudgetsWithStatus } from './budget.service';
import { AppError } from '../utils/apiResponse';
import { generateOpenAiCompatibleChat, generateOpenAiCompatibleCompletion, LlmChatMessage } from '../utils/llmClient';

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
  const pctText = metrics.percentageIncrease !== null ? ` (+${metrics.percentageIncrease.toFixed(1)}%)` : '';
  const topRegions = Array.from(new Set(supportingRecords.map((r) => r.region).filter(Boolean))).slice(0, 3);
  const topEnvs = Array.from(new Set(supportingRecords.map((r) => r.environment).filter(Boolean))).slice(0, 3);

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

export async function explainAnomaly(userId: string, input: ExplainAnomalyInput): Promise<ExplainAnomalyResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new AppError(400, 'INVALID_DATE', 'date must be in YYYY-MM-DD format');
  }

  const currency = input.currency.toUpperCase();
  const targetStart = new Date(`${input.date}T00:00:00.000Z`);
  const targetEnd = new Date(`${input.date}T23:59:59.999Z`);
  const historyStart = new Date(targetStart.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [dailyAgg, records] = await Promise.all([
    BillingRecordModel.aggregate<{ _id: string; totalCost: number }>([
      { $match: { userId, service: input.service, currency, usageDate: { $gte: historyStart, $lte: targetEnd } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$usageDate', timezone: 'UTC' } }, totalCost: { $sum: '$cost' } } },
      { $sort: { _id: 1 } },
    ]),
    BillingRecordModel.find({ userId, service: input.service, currency, usageDate: { $gte: targetStart, $lte: targetEnd } })
      .sort({ cost: -1 })
      .limit(10)
      .lean(),
  ]);

  const targetRow = dailyAgg.find((d) => d._id === input.date);
  const actualCost = Number((targetRow?.totalCost ?? 0).toFixed(4));
  const historicalValues = dailyAgg.filter((d) => d._id < input.date).map((d) => d.totalCost);

  const baselineCost = Number(computeMedian(historicalValues).toFixed(4));
  const mad = Number(computeMad(historicalValues, baselineCost).toFixed(4));
  const effectiveBaseline = Math.max(0, baselineCost);
  const additionalCost = Number((actualCost - effectiveBaseline).toFixed(4));
  const percentageIncrease =
    effectiveBaseline > 0 ? Number((((actualCost - effectiveBaseline) / effectiveBaseline) * 100).toFixed(2)) : null;

  const isAnomaly =
    historicalValues.length >= 7 &&
    actualCost > 0 &&
    additionalCost >= 5 &&
    actualCost >= (effectiveBaseline > 0 ? Math.max(effectiveBaseline * 1.5, effectiveBaseline + 2 * mad) : 5);

  const metrics = { actualCost, baselineCost, mad, additionalCost, percentageIncrease, observedHistoricalDays: historicalValues.length, isAnomaly };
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
  return {
    service: input.service,
    date: input.date,
    currency,
    explanation: aiResult
      ? aiResult.content
      : buildFallbackAnomalyExplanation(input.service, input.date, currency, metrics, supportingRecords),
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
    supportingData = { hasData: summary.hasData, currency: summary.currency, period: summary.period, totalSpending: summary.totalSpending, topServices: top };
    fallbackAnswer =
      summary.hasData && top.length > 0
        ? `Your highest-spending service in the latest billing period is ${top[0].key} at ${top[0].totalCost.toFixed(2)} ${summary.currency} (${top[0].percentageOfTotal}% of ${summary.totalSpending.toFixed(2)} ${summary.currency} total).`
        : 'No billing records are available yet. Upload a billing CSV to analyze top services.';
  } else if (questionType === 'month_comparison') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'service', currency });
    supportingData = { hasData: summary.hasData, currency: summary.currency, period: summary.period, currentPeriodTotal: summary.currentPeriodTotal, previousPeriodTotal: summary.previousPeriodTotal, percentageChange: summary.percentageChange };
    if (!summary.hasData) fallbackAnswer = 'No billing records are available yet for period comparison.';
    else if (summary.previousPeriodTotal === 0) fallbackAnswer = `Current period spending is ${summary.currentPeriodTotal.toFixed(2)} ${summary.currency}. There is no spending recorded in the immediately preceding period for comparison.`;
    else fallbackAnswer = `Spending ${(summary.percentageChange ?? 0) >= 0 ? 'increased' : 'decreased'} by ${Math.abs(summary.percentageChange ?? 0).toFixed(2)}% from ${summary.previousPeriodTotal.toFixed(2)} ${summary.currency} in the previous period to ${summary.currentPeriodTotal.toFixed(2)} ${summary.currency} in the current period.`;
  } else if (questionType === 'environment_spend') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'environment', currency });
    supportingData = { hasData: summary.hasData, currency: summary.currency, period: summary.period, environments: summary.groupedSpending };
    const top = summary.groupedSpending[0];
    fallbackAnswer = summary.hasData && top ? `Across environments, ${top.key} accounts for the largest share at ${top.totalCost.toFixed(2)} ${summary.currency} (${top.percentageOfTotal}% of total spending).` : 'No environment spending data is available yet.';
  } else if (questionType === 'project_spend') {
    const summary = await getAnalyticsSummary(userId, { groupBy: 'project', currency });
    supportingData = { hasData: summary.hasData, currency: summary.currency, period: summary.period, projects: summary.groupedSpending.slice(0, 5) };
    const top = summary.groupedSpending[0];
    fallbackAnswer = summary.hasData && top ? `Your top project by spend is ${top.key} with ${top.totalCost.toFixed(2)} ${summary.currency} (${top.percentageOfTotal}% of total spending).` : 'No project spending data is available yet.';
  } else {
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
        ? { service: topAnomaly.service, date: topAnomaly.date, actualCost: topAnomaly.actualCost, baselineCost: topAnomaly.baselineCost, additionalCost: topAnomaly.additionalCost, severity: topAnomaly.severity, currency: topAnomaly.currency }
        : null,
    };

    if (!summary.hasData) fallbackAnswer = 'No billing data is imported yet to evaluate spending concerns.';
    else if (topAnomaly) fallbackAnswer = `The most significant concern is a ${topAnomaly.severity}-severity spending anomaly on ${topAnomaly.service} on ${topAnomaly.date}: actual cost was ${topAnomaly.actualCost.toFixed(2)} ${topAnomaly.currency} vs. a ${topAnomaly.baselineCost.toFixed(2)} ${topAnomaly.currency} baseline (+${topAnomaly.additionalCost.toFixed(2)} ${topAnomaly.currency} additional cost).`;
    else {
      const topSvc = summary.groupedSpending[0];
      fallbackAnswer = topSvc ? `No spending anomalies exceeded the detection threshold in this period. Your primary cost driver is ${topSvc.key} at ${topSvc.totalCost.toFixed(2)} ${summary.currency} (${topSvc.percentageOfTotal}% of total).` : 'No anomalies or significant spending increases were detected.';
    }
  }

  if (!supportingData.hasData) {
    return { questionType, answer: fallbackAnswer, usedFallback: true, provider: 'deterministic-fallback', supportingData };
  }

  const aiResult = await generateOpenAiCompatibleCompletion(SYSTEM_PROMPT, JSON.stringify({ questionType, supportingData }));
  return {
    questionType,
    answer: aiResult ? aiResult.content : fallbackAnswer,
    usedFallback: !aiResult,
    provider: aiResult ? `${aiResult.provider}:${aiResult.model}` : 'deterministic-fallback',
    supportingData,
  };
}

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatAssistantResult {
  reply: string;
  usedFallback: boolean;
  provider: string;
  hasData: boolean;
  period: { from: string; to: string } | null;
}

function buildFallbackChatReply(
  message: string,
  snapshot: {
    currency: string | null;
    currentPeriodTotal: number;
    previousPeriodTotal: number;
    percentageChange: number | null;
    topServices: Array<{ key: string; totalCost: number; percentageOfTotal: number }>;
    environments: Array<{ key: string; totalCost: number; percentageOfTotal: number }>;
    projects: Array<{ key: string; totalCost: number; percentageOfTotal: number }>;
    anomalies: Array<{ service: string; date: string; actualCost: number; baselineCost: number; additionalCost: number; severity: string; currency: string }>;
    budgets: Array<{ name: string; amount: number; currentSpending: number; percentageConsumed: number; thresholdStatus: string; currency: string }>;
  }
): string {
  const q = message.toLowerCase();
  const curr = snapshot.currency || 'USD';

  if (q.includes('budget')) {
    if (snapshot.budgets.length === 0) {
      return 'No budgets are configured yet. You can create a monthly budget on the Budgets page.';
    }
    const summary = snapshot.budgets
      .slice(0, 3)
      .map((b) => `${b.name}: ${b.currentSpending.toFixed(2)} / ${b.amount.toFixed(2)} ${b.currency} (${b.percentageConsumed.toFixed(1)}%, ${b.thresholdStatus})`)
      .join('; ');
    return `Current budget status: ${summary}.`;
  }

  if (q.includes('anomal') || q.includes('spike') || q.includes('concern') || q.includes('unusual')) {
    if (snapshot.anomalies.length === 0) {
      return `No spending anomalies exceeded the detection threshold in this period. Total spend is ${snapshot.currentPeriodTotal.toFixed(2)} ${curr}.`;
    }
    const top = snapshot.anomalies[0];
    return `Top anomaly: ${top.service} on ${top.date} (${top.severity} severity) reached ${top.actualCost.toFixed(2)} ${top.currency} vs. a ${top.baselineCost.toFixed(2)} ${top.currency} baseline (+${top.additionalCost.toFixed(2)} ${top.currency}).`;
  }

  if (q.includes('env')) {
    const topEnv = snapshot.environments[0];
    return topEnv
      ? `Top environment is ${topEnv.key} at ${topEnv.totalCost.toFixed(2)} ${curr} (${topEnv.percentageOfTotal}% of total period spend).`
      : 'No environment breakdown is available.';
  }

  if (q.includes('project') || q.includes('app')) {
    const topProj = snapshot.projects[0];
    return topProj
      ? `Top project is ${topProj.key} at ${topProj.totalCost.toFixed(2)} ${curr} (${topProj.percentageOfTotal}% of total period spend).`
      : 'No project breakdown is available.';
  }

  const topSvc = snapshot.topServices[0];
  const changeText =
    snapshot.percentageChange !== null
      ? ` (${snapshot.percentageChange >= 0 ? '+' : ''}${snapshot.percentageChange.toFixed(1)}% vs previous period)`
      : '';
  return `Total spending in the active period is ${snapshot.currentPeriodTotal.toFixed(2)} ${curr}${changeText}.${topSvc ? ` Top service is ${topSvc.key} at ${topSvc.totalCost.toFixed(2)} ${curr} (${topSvc.percentageOfTotal}%).` : ''}${snapshot.anomalies.length > 0 ? ` ${snapshot.anomalies.length} anomaly alert(s) detected.` : ''}`;
}

export async function chatWithSpendAssistant(
  userId: string,
  message: string,
  history: ChatTurnInput[] = [],
  currency?: string
): Promise<ChatAssistantResult> {
  const [serviceSummary, projectSummary, envSummary, anomalyRes, budgetRes, imports] = await Promise.all([
    getAnalyticsSummary(userId, { groupBy: 'service', currency }),
    getAnalyticsSummary(userId, { groupBy: 'project', currency }),
    getAnalyticsSummary(userId, { groupBy: 'environment', currency }),
    getAnomaliesForUser(userId, {}),
    listBudgetsWithStatus(userId),
    listUserImports(userId),
  ]);

  if (!serviceSummary.hasData) {
    return {
      reply: 'You have not imported any billing CSVs yet. Go to Upload CSV to import a FOCUS billing file, and then I can answer questions about your spending, anomalies, and budgets.',
      usedFallback: true,
      provider: 'deterministic-fallback',
      hasData: false,
      period: null,
    };
  }

  const snapshot = {
    period: serviceSummary.period,
    currency: serviceSummary.currency,
    availableCurrencies: serviceSummary.availableCurrencies,
    currentPeriodTotal: serviceSummary.currentPeriodTotal,
    previousPeriodTotal: serviceSummary.previousPeriodTotal,
    percentageChange: serviceSummary.percentageChange,
    currencyTotals: serviceSummary.currencyTotals,
    topServices: serviceSummary.groupedSpending.slice(0, 12),
    projects: projectSummary.groupedSpending.slice(0, 10),
    environments: envSummary.groupedSpending.slice(0, 10),
    dailySpending: serviceSummary.dailySpending.slice(-31),
    anomalies: anomalyRes.anomalies.slice(0, 10).map((a) => ({
      service: a.service,
      date: a.date,
      currency: a.currency,
      actualCost: a.actualCost,
      baselineCost: a.baselineCost,
      additionalCost: a.additionalCost,
      percentageIncrease: a.percentageIncrease,
      severity: a.severity,
      topRecord: a.supportingRecords[0]
        ? {
            project: a.supportingRecords[0].project,
            environment: a.supportingRecords[0].environment,
            region: a.supportingRecords[0].region,
            chargeDescription: a.supportingRecords[0].chargeDescription,
            cost: a.supportingRecords[0].cost,
          }
        : null,
    })),
    budgets: budgetRes.budgets.map((b) => ({
      name: b.name,
      month: b.month,
      amount: b.amount,
      currency: b.currency,
      scope: b.scope,
      currentSpending: b.currentSpending,
      remainingAmount: b.remainingAmount,
      percentageConsumed: b.percentageConsumed,
      thresholdStatus: b.thresholdStatus,
    })),
    imports: imports.slice(0, 5).map((i) => ({
      fileName: i.fileName,
      insertedRows: i.insertedRows,
      periodStart: i.periodStart,
      periodEnd: i.periodEnd,
    })),
  };

  const chatSystemPrompt = [
    'You are CloudSpend Assistant, a helpful cloud-finance analyst embedded in the CloudSpend app.',
    'Answer the user question using ONLY the verified MongoDB Spend Snapshot below.',
    'Never invent numbers, services, dates, or resources not present in the snapshot.',
    'If the requested detail is not in the snapshot, state that clearly.',
    'Keep answers concise (2-5 sentences) and actionable.',
    `VERIFIED SPEND SNAPSHOT: ${JSON.stringify(snapshot)}`,
  ].join('\n');

  const recentHistory: LlmChatMessage[] = history.slice(-6).map((h) => ({
    role: h.role,
    content: h.content,
  }));

  const aiResult = await generateOpenAiCompatibleChat([
    { role: 'system', content: chatSystemPrompt },
    ...recentHistory,
    { role: 'user', content: message.trim() },
  ]);

  return {
    reply: aiResult ? aiResult.content : buildFallbackChatReply(message, snapshot),
    usedFallback: !aiResult,
    provider: aiResult ? `${aiResult.provider}:${aiResult.model}` : 'deterministic-fallback',
    hasData: true,
    period: serviceSummary.period
      ? { from: serviceSummary.period.from, to: serviceSummary.period.to }
      : null,
  };
}

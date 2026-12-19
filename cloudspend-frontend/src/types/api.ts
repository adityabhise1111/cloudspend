export interface ApiSuccessResponse<T, M = Record<string, unknown>> {
  data: T;
  meta: M;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Array<{ path?: string; message?: string }>;
  };
}

export interface CurrencySummary {
  currency: string;
  totalCost: number;
  recordCount: number;
}

export interface PreviewRecord {
  usageDate: string;
  service: string;
  usageType: string;
  resourceId: string;
  cost: number;
  currency: string;
  project: string;
  environment: string;
  businessUnit: string;
  region: string;
  provider: string;
}

export interface CsvPreviewResult {
  detectedSchema: 'focus' | 'aws_cur';
  sourceCostField: string;
  periodStart: string | null;
  periodEnd: string | null;
  totalRows: number;
  validRows: number;
  rejectedRows: number;
  rejectionSample: Array<{ rowNumber: number; reason: string }>;
  currencySummary: CurrencySummary[];
  warnings: string[];
  previewRecords: PreviewRecord[];
}

export interface ImportCsvResult {
  importId: string;
  fileName: string;
  status: 'processing' | 'completed' | 'failed';
  sourceSchema: 'focus' | 'aws_cur';
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
  periodStart: string | null;
  periodEnd: string | null;
  currencySummary: CurrencySummary[];
}

export interface ImportHistoryItem {
  id: string;
  fileName: string;
  status: 'processing' | 'completed' | 'failed';
  periodStart: string | null;
  periodEnd: string | null;
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
  currencySummary: CurrencySummary[];
  sourceSchema: 'focus' | 'aws_cur';
  createdAt: string;
}

export interface BillingRecordItem {
  id: string;
  importId: string;
  usageDate: string;
  service: string;
  usageType: string;
  resourceId: string;
  cost: number;
  currency: string;
  project: string;
  environment: string;
  businessUnit: string;
  region: string;
  provider: string;
  chargeCategory: string;
  chargeDescription: string;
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

export interface CurrencyTotal {
  currency: string;
  currentTotal: number;
  previousTotal: number;
  percentageChange: number | null;
}

export interface AnalyticsSummary {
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

export interface AnomalyItem {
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
  severity: 'low' | 'medium' | 'high';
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

export interface BudgetStatusItem {
  id: string;
  name: string;
  amount: number;
  currency: string;
  period: 'monthly';
  scope: {
    type: 'overall' | 'service' | 'project' | 'environment';
    value?: string;
  };
  month: string;
  currentSpending: number;
  remainingAmount: number;
  percentageConsumed: number;
  thresholdStatus: 'ok' | 'warning' | 'exceeded';
  createdAt: string;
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

export type PresetQuestionType =
  | 'top_service'
  | 'month_comparison'
  | 'environment_spend'
  | 'project_spend'
  | 'biggest_concern'
  | 'spend_increase';

export interface AskQuestionResult {
  questionType: PresetQuestionType;
  answer: string;
  usedFallback: boolean;
  provider: string;
  supportingData: Record<string, unknown>;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  usedFallback?: boolean;
}

export interface ChatAssistantResult {
  reply: string;
  usedFallback: boolean;
  provider: string;
  hasData: boolean;
  period: { from: string; to: string } | null;
}

export interface CostAuditCategoryFinding {
  category: string;
  label: string;
  cost: number;
  recordCount: number;
  percentageOfTotalSpend: number | null;
  recommendation: string;
  investigationSteps: string[];
  topResources: Array<{ resourceId: string; cost: number; recordCount: number }>;
  services: string[];
  regions: string[];
  chargeDescriptions: string[];
  supportingRecords: Array<{
    id: string;
    usageDate: string;
    service: string;
    resourceId: string;
    region: string;
    project: string;
    environment: string;
    cost: number;
    currency: string;
    chargeDescription: string;
  }>;
}

export interface CostAuditResult {
  hasData: boolean;
  currency: string | null;
  availableCurrencies: string[];
  period: { from: string; to: string } | null;
  calculationBasis: string;
  summary: {
    totalSpend: number;
    positiveTotalSpend: number;
    creditsTotal: number;
    creditRecordCount: number;
    networkSpend: number;
    nonNetworkSpend: number;
    networkSpendPercentage: number | null;
    categoriesDetected: number;
  };
  categories: CostAuditCategoryFinding[];
}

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

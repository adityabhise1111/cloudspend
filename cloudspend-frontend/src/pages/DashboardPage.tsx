import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  Layers,
  PiggyBank,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  LoadingState,
} from '../components/Primitives';
import { extractApiErrorMessage, useApiClient } from '../config/api';
import { formatCurrency, formatDate, formatPercent } from '../utils/format';
import type {
  AnalyticsSummary,
  AnomaliesResponse,
  BudgetStatusItem,
} from '../types/api';

export function DashboardPage() {
  const api = useApiClient();

  const serviceQuery = useQuery({
    queryKey: ['analytics', 'summary', 'service'],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', { groupBy: 'service' }),
  });

  const projectQuery = useQuery({
    queryKey: ['analytics', 'summary', 'project'],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', { groupBy: 'project' }),
  });

  const envQuery = useQuery({
    queryKey: ['analytics', 'summary', 'environment'],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', { groupBy: 'environment' }),
  });

  const anomaliesQuery = useQuery({
    queryKey: ['anomalies'],
    queryFn: () => api.get<AnomaliesResponse>('/anomalies'),
  });

  const budgetsQuery = useQuery({
    queryKey: ['budgets'],
    queryFn: () => api.getWithMeta<BudgetStatusItem[], { month?: string }>('/budgets'),
  });

  if (serviceQuery.isLoading) {
    return <LoadingState label="Loading CloudSpend dashboard..." />;
  }

  if (serviceQuery.isError) {
    return <ErrorAlert message={extractApiErrorMessage(serviceQuery.error)} />;
  }

  const summary = serviceQuery.data;
  if (!summary || !summary.hasData) {
    return (
      <EmptyState
        icon={<Upload className="h-6 w-6" />}
        title="No billing data imported yet"
        description="Upload a FOCUS-formatted cloud billing CSV to unlock spending breakdowns, anomaly detection, budget tracking, and AI explanations."
        action={
          <Link to="/upload">
            <Button>
              <Upload className="h-4 w-4" />
              Upload Billing CSV
            </Button>
          </Link>
        }
      />
    );
  }

  const currency = summary.currency || 'USD';
  const pct = summary.percentageChange;
  const anomalies = anomaliesQuery.data?.anomalies ?? [];
  const budgets = budgetsQuery.data?.data ?? [];
  const budgetMonth = budgetsQuery.data?.meta?.month;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Spending Overview</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active billing period: {formatDate(summary.period?.from)} to{' '}
            {formatDate(summary.period?.to)}
            {summary.availableCurrencies.length > 1 &&
              ` · Primary currency: ${currency}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/upload">
            <Button variant="secondary" size="sm">
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </Button>
          </Link>
          <Link to="/ask">
            <Button size="sm">Ask CloudSpend</Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Period Spend</span>
            <DollarSign className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(summary.currentPeriodTotal, currency)}
          </div>
          <div className="mt-1.5 flex items-center gap-1 text-xs">
            {pct !== null ? (
              <>
                {pct >= 0 ? (
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                ) : (
                  <ArrowDownRight className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className={pct >= 0 ? 'font-medium text-rose-600 dark:text-rose-400' : 'font-medium text-emerald-600 dark:text-emerald-400'}>
                  {formatPercent(pct)}
                </span>
                <span className="text-slate-500 dark:text-slate-400">vs prev period</span>
              </>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">No previous period data</span>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Top Service</span>
            <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 truncate text-lg font-semibold text-slate-900 dark:text-white">
            {summary.groupedSpending[0]?.key || '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {summary.groupedSpending[0]
              ? `${formatCurrency(summary.groupedSpending[0].totalCost, currency)} (${summary.groupedSpending[0].percentageOfTotal}%)`
              : '—'}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Detected Anomalies</span>
            <AlertTriangle className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {anomalies.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/anomalies" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              {anomalies.length > 0 ? 'Investigate anomalies →' : 'View anomaly rules →'}
            </Link>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Active Budgets ({budgetMonth || '—'})</span>
            <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {budgets.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/budgets" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              Manage budgets →
            </Link>
          </div>
        </Card>
      </div>

      {/* Daily Trend Chart */}
      <Card>
        <CardHeader
          title="Daily Spending Trend"
          subtitle={`Daily aggregated cost in ${currency}`}
        />
        <div className="h-72 px-4 py-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={summary.dailySpending}>
              <defs>
                <linearGradient id="spendGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickFormatter={(v) => String(v).slice(5)}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickFormatter={(v) => formatCurrency(Number(v), currency)}
                width={80}
              />
              <Tooltip
                formatter={(value) => [formatCurrency(Number(value), currency), 'Cost']}
              />
              <Area
                type="monotone"
                dataKey="totalCost"
                stroke="#4f46e5"
                strokeWidth={2}
                fill="url(#spendGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Breakdowns Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Top Services" subtitle="By period cost" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {summary.groupedSpending.slice(0, 6).map((item) => (
              <div key={item.key} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="truncate pr-3 font-medium text-slate-800 dark:text-slate-200">{item.key}</span>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatCurrency(item.totalCost, currency)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.percentageOfTotal}%</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Project Breakdown" subtitle="From normalized tags" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(projectQuery.data?.groupedSpending ?? []).slice(0, 6).map((item) => (
              <div key={item.key} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="truncate pr-3 font-medium text-slate-800 dark:text-slate-200">{item.key}</span>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatCurrency(item.totalCost, currency)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.percentageOfTotal}%</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Environment Breakdown" subtitle="From normalized tags" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(envQuery.data?.groupedSpending ?? []).slice(0, 6).map((item) => (
              <div key={item.key} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="truncate pr-3 font-medium text-slate-800 dark:text-slate-200">{item.key}</span>
                <div className="shrink-0 text-right tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatCurrency(item.totalCost, currency)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{item.percentageOfTotal}%</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Recent Anomalies & Budgets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Recent Anomalies"
            subtitle="Median + MAD 14-day baseline detection"
            action={
              <Link to="/anomalies" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                View all
              </Link>
            }
          />
          <div className="p-5">
            {anomalies.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No anomalies exceeded the detection threshold (1.5x baseline and ≥ $5 additional cost) in this period.
              </p>
            ) : (
              <div className="space-y-3">
                {anomalies.slice(0, 4).map((a) => (
                  <div
                    key={`${a.service}-${a.date}-${a.currency}`}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            a.severity === 'high'
                              ? 'danger'
                              : a.severity === 'medium'
                              ? 'warning'
                              : 'info'
                          }
                        >
                          {a.severity.toUpperCase()}
                        </Badge>
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {a.service}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {a.date} · Baseline {formatCurrency(a.baselineCost, a.currency)} → Actual{' '}
                        {formatCurrency(a.actualCost, a.currency)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-sm font-bold text-rose-600 dark:text-rose-400">
                        +{formatCurrency(a.additionalCost, a.currency)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {formatPercent(a.percentageIncrease)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Budget Status"
            subtitle={budgetMonth ? `Month: ${budgetMonth}` : undefined}
            action={
              <Link to="/budgets" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                Manage
              </Link>
            }
          />
          <div className="p-5">
            {budgets.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No budgets configured yet. Create a monthly budget to track spending thresholds.
              </p>
            ) : (
              <div className="space-y-4">
                {budgets.slice(0, 4).map((b) => (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-900 dark:text-white">{b.name}</span>
                      <Badge
                        variant={
                          b.thresholdStatus === 'exceeded'
                            ? 'danger'
                            : b.thresholdStatus === 'warning'
                            ? 'warning'
                            : 'success'
                        }
                      >
                        {b.percentageConsumed.toFixed(0)}%
                      </Badge>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          b.thresholdStatus === 'exceeded'
                            ? 'bg-rose-600'
                            : b.thresholdStatus === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, b.percentageConsumed))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>Spent: {formatCurrency(b.currentSpending, b.currency)}</span>
                      <span>Limit: {formatCurrency(b.amount, b.currency)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

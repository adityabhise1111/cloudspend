import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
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
  BillingRecordItem,
  CostDriverGroupBy,
  CostDriversResult,
} from '../types/api';

type GroupByOption = 'service' | 'project' | 'environment' | 'day';

export function AnalyticsPage() {
  const api = useApiClient();
  const [groupBy, setGroupBy] = useState<GroupByOption>('service');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [currency, setCurrency] = useState('');
  const [page, setPage] = useState(1);
  const [driverGroupBy, setDriverGroupBy] = useState<CostDriverGroupBy>('service');
  const [drillService, setDrillService] = useState<string | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['analytics', 'summary', groupBy, from, to, currency],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', {
        groupBy,
        from: from || undefined,
        to: to || undefined,
        currency: currency || undefined,
      }),
  });

  const effectiveDriverGroupBy: CostDriverGroupBy = drillService ? 'resourceId' : driverGroupBy;

  const driversQuery = useQuery({
    queryKey: ['analytics', 'cost-drivers', effectiveDriverGroupBy, drillService, from, to, currency],
    queryFn: () =>
      api.get<CostDriversResult>('/analytics/cost-drivers', {
        groupBy: effectiveDriverGroupBy,
        service: drillService || undefined,
        startDate: from || undefined,
        endDate: to || undefined,
        currency: currency || undefined,
      }),
  });

  const recordsQuery = useQuery({
    queryKey: ['billing', 'records', from, to, currency, page],
    queryFn: () =>
      api.getWithMeta<
        BillingRecordItem[],
        { page: number; total: number; totalPages: number }
      >('/billing/records', {
        from: from || undefined,
        to: to || undefined,
        currency: currency || undefined,
        page,
        limit: 25,
      }),
  });

  if (summaryQuery.isLoading) {
    return <LoadingState label="Running spending analytics..." />;
  }

  if (summaryQuery.isError) {
    return <ErrorAlert message={extractApiErrorMessage(summaryQuery.error)} />;
  }

  const summary = summaryQuery.data;
  if (!summary || !summary.hasData) {
    return (
      <EmptyState
        title="No analytics data available"
        description="Import a billing CSV to explore spending by service, project, environment, or day."
      />
    );
  }

  const activeCurrency = summary.currency || 'USD';
  const records = recordsQuery.data?.data ?? [];
  const pagination = recordsQuery.data?.meta;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Spending Analytics</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Period: {formatDate(summary.period?.from)} to {formatDate(summary.period?.to)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as GroupByOption)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="service">Group by Service</option>
            <option value="project">Group by Project</option>
            <option value="environment">Group by Environment</option>
            <option value="day">Group by Day</option>
          </select>

          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="To date"
          />
          {summary.availableCurrencies.length > 1 && (
            <select
              value={currency || activeCurrency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {summary.availableCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          {(from || to) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFrom('');
                setTo('');
                setPage(1);
              }}
            >
              Reset Dates
            </Button>
          )}
        </div>
      </div>

      {/* Chart */}
      <Card>
        <CardHeader
          title={`Spending by ${groupBy}`}
          subtitle={`Total: ${formatCurrency(summary.totalSpending, activeCurrency)}`}
        />
        <div className="h-72 px-4 py-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={summary.groupedSpending.slice(0, 12)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="key"
                tick={{ fontSize: 11, fill: '#64748b' }}
                interval={0}
                angle={-15}
                textAnchor="end"
                height={55}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickFormatter={(v) => formatCurrency(Number(v), activeCurrency)}
                width={80}
              />
              <Tooltip
                formatter={(value) => [
                  formatCurrency(Number(value), activeCurrency),
                  'Cost',
                ]}
              />
              <Bar dataKey="totalCost" fill="#4f46e5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Grouped Table */}
      <Card>
        <CardHeader title="Grouped Breakdown" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5 font-medium capitalize">{groupBy}</th>
                <th className="px-4 py-2.5 text-right font-medium">Records</th>
                <th className="px-4 py-2.5 text-right font-medium">Share</th>
                <th className="px-4 py-2.5 text-right font-medium">Total Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.groupedSpending.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{row.key}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {row.recordCount}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {row.percentageOfTotal}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatCurrency(row.totalCost, row.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* What Changed? Cost Driver Analysis */}
      <Card>
        <CardHeader
          title={
            drillService
              ? `What Changed? — Resource Drill-Down for ${drillService}`
              : 'What Changed? — Cost Driver Analysis'
          }
          subtitle={
            driversQuery.data?.period
              ? `Comparing ${formatDate(driversQuery.data.period.currentFrom)}–${formatDate(
                  driversQuery.data.period.currentTo
                )} vs. ${formatDate(driversQuery.data.period.previousFrom)}–${formatDate(
                  driversQuery.data.period.previousTo
                )}`
              : 'Period-over-period cost attribution'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {drillService && (
                <Button size="sm" variant="secondary" onClick={() => setDrillService(null)}>
                  ← Back to All Services
                </Button>
              )}
              {!drillService && (
                <select
                  value={driverGroupBy}
                  onChange={(e) => setDriverGroupBy(e.target.value as CostDriverGroupBy)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  aria-label="Cost driver dimension"
                >
                  <option value="service">By Service</option>
                  <option value="resourceId">By Resource</option>
                  <option value="project">By Project</option>
                  <option value="environment">By Environment</option>
                  <option value="region">By Region</option>
                  <option value="provider">By Provider</option>
                </select>
              )}
            </div>
          }
        />

        {driversQuery.isLoading ? (
          <LoadingState label="Calculating cost drivers..." />
        ) : driversQuery.isError ? (
          <div className="p-5">
            <ErrorAlert message={extractApiErrorMessage(driversQuery.error)} />
          </div>
        ) : !driversQuery.data || driversQuery.data.insufficientHistory ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
            Insufficient historical data in the comparison period (
            {formatDate(driversQuery.data?.period?.previousFrom)} to{' '}
            {formatDate(driversQuery.data?.period?.previousTo)}) to compute period-over-period cost
            drivers.
          </div>
        ) : (
          <div className="space-y-5 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Previous Period</div>
                <div className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(driversQuery.data.summary.previousCost, activeCurrency)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Current Period</div>
                <div className="mt-1 text-base font-semibold tabular-nums">
                  {formatCurrency(driversQuery.data.summary.currentCost, activeCurrency)}
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Net Change</div>
                <div
                  className={`mt-1 text-base font-bold tabular-nums ${
                    driversQuery.data.summary.difference > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : driversQuery.data.summary.difference < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : ''
                  }`}
                >
                  {driversQuery.data.summary.difference > 0 ? '+' : ''}
                  {formatCurrency(driversQuery.data.summary.difference, activeCurrency)}{' '}
                  <span className="text-xs font-normal">
                    ({formatPercent(driversQuery.data.summary.percentageChange)})
                  </span>
                </div>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                <div className="text-xs text-slate-500 dark:text-slate-400">Top Driver</div>
                <div className="mt-1 truncate text-sm font-semibold">
                  {driversQuery.data.drivers[0]?.name || '—'}
                </div>
              </div>
            </div>

            {driversQuery.data.drivers.length > 0 && (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={driversQuery.data.drivers.slice(0, 10)}
                    layout="vertical"
                    margin={{ left: 20, right: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatCurrency(Number(v), activeCurrency)}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={160}
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <ReferenceLine x={0} stroke="#94a3b8" />
                    <Tooltip
                      formatter={(v) => [
                        formatCurrency(Number(v), activeCurrency),
                        'Cost Change',
                      ]}
                    />
                    <Bar dataKey="difference" radius={[0, 4, 4, 0]}>
                      {driversQuery.data.drivers.slice(0, 10).map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.difference >= 0 ? '#e11d48' : '#10b981'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-medium capitalize">{effectiveDriverGroupBy}</th>
                    <th className="px-3 py-2 text-right font-medium">Previous</th>
                    <th className="px-3 py-2 text-right font-medium">Current</th>
                    <th className="px-3 py-2 text-right font-medium">Difference</th>
                    <th className="px-3 py-2 text-right font-medium">% Change</th>
                    <th className="px-3 py-2 text-right font-medium">Contribution</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {driversQuery.data.drivers.map((d) => (
                    <tr key={d.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white">
                        {!drillService && driverGroupBy === 'service' ? (
                          <button
                            type="button"
                            onClick={() => setDrillService(d.name)}
                            className="text-left text-indigo-600 hover:underline dark:text-indigo-400"
                            title="Drill down into contributing resources"
                          >
                            {d.name}
                          </button>
                        ) : (
                          <span
                            className={
                              effectiveDriverGroupBy === 'resourceId' ? 'font-mono text-[11px]' : ''
                            }
                          >
                            {d.name}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCurrency(d.previousCost, activeCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(d.currentCost, activeCurrency)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                          d.difference > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : d.difference < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        {d.difference > 0 ? '+' : ''}
                        {formatCurrency(d.difference, activeCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {d.percentageChange !== null ? formatPercent(d.percentageChange) : 'New'}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {d.contributionPercentage !== null
                          ? `${d.contributionPercentage.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant={
                            d.classification === 'increased' ||
                            d.classification === 'newly_observed'
                              ? 'danger'
                              : d.classification === 'decreased' ||
                                d.classification === 'no_longer_observed'
                              ? 'success'
                              : 'neutral'
                          }
                        >
                          {d.classification.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* Detailed Records */}
      <Card>
        <CardHeader
          title="Detailed Billing Records"
          subtitle={pagination ? `Page ${pagination.page} of ${pagination.totalPages} (${pagination.total} records)` : undefined}
          action={
            pagination && (
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5 font-medium">Date</th>
                <th className="px-4 py-2.5 font-medium">Service</th>
                <th className="px-4 py-2.5 font-medium">Project</th>
                <th className="px-4 py-2.5 font-medium">Env</th>
                <th className="px-4 py-2.5 font-medium">Resource</th>
                <th className="px-4 py-2.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600 dark:text-slate-400">
                    {formatDate(r.usageDate)}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{r.service}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{r.project}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{r.environment}</td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-slate-500 dark:text-slate-400">
                    {r.resourceId || '—'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">
                    {formatCurrency(r.cost, r.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

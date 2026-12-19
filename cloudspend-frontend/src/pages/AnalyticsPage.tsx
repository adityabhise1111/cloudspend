import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorAlert,
  LoadingState,
} from '../components/Primitives';
import { extractApiErrorMessage, useApiClient } from '../config/api';
import { formatCurrency, formatDate } from '../utils/format';
import type { AnalyticsSummary, BillingRecordItem } from '../types/api';

type GroupByOption = 'service' | 'project' | 'environment' | 'day';

export function AnalyticsPage() {
  const api = useApiClient();
  const [groupBy, setGroupBy] = useState<GroupByOption>('service');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [currency, setCurrency] = useState('');
  const [page, setPage] = useState(1);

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

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PiggyBank, Plus, Trash2 } from 'lucide-react';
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
import { formatCurrency } from '../utils/format';
import type { BudgetStatusItem } from '../types/api';

type ScopeType = 'overall' | 'service' | 'project' | 'environment';

export function BudgetsPage() {
  const api = useApiClient();
  const queryClient = useQueryClient();

  const [month, setMonth] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('500');
  const [currency, setCurrency] = useState('USD');
  const [scopeType, setScopeType] = useState<ScopeType>('overall');
  const [scopeValue, setScopeValue] = useState('');

  const budgetsQuery = useQuery({
    queryKey: ['budgets', month],
    queryFn: () =>
      api.getWithMeta<BudgetStatusItem[], { month: string }>('/budgets', {
        month: month || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post<BudgetStatusItem>('/budgets', {
        name,
        amount: Number(amount),
        currency: currency.toUpperCase(),
        period: 'monthly',
        scope: {
          type: scopeType,
          value: scopeType === 'overall' ? undefined : scopeValue,
        },
      }),
    onSuccess: () => {
      setName('');
      setScopeValue('');
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.del(`/budgets/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    createMutation.mutate();
  }

  const budgets = budgetsQuery.data?.data ?? [];
  const activeMonth = budgetsQuery.data?.meta?.month;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Monthly Budgets</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track spending against monthly limits. Default month uses the latest month in your imported data ({activeMonth || '—'}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="Filter budget month"
          />
          {month && (
            <Button variant="secondary" size="sm" onClick={() => setMonth('')}>
              Default Month
            </Button>
          )}
        </div>
      </div>

      {(createMutation.isError || deleteMutation.isError || budgetsQuery.isError) && (
        <ErrorAlert
          message={extractApiErrorMessage(
            createMutation.error || deleteMutation.error || budgetsQuery.error
          )}
        />
      )}

      {/* Create Budget Form */}
      <Card>
        <CardHeader title="Create Budget" subtitle="Set an overall, service, project, or environment limit" />
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Budget Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Production Budget"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Monthly Limit</label>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Currency</label>
            <input
              type="text"
              required
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Scope</label>
            <select
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as ScopeType)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="overall">Overall</option>
              <option value="service">Service</option>
              <option value="project">Project</option>
              <option value="environment">Environment</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            {scopeType !== 'overall' && (
              <input
                type="text"
                required
                placeholder={`Enter ${scopeType}`}
                value={scopeValue}
                onChange={(e) => setScopeValue(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            )}
            <Button type="submit" disabled={createMutation.isPending} className="shrink-0">
              <Plus className="h-4 w-4" />
              Create
            </Button>
          </div>
        </form>
      </Card>

      {/* Budgets List */}
      {budgetsQuery.isLoading ? (
        <LoadingState label="Loading budgets..." />
      ) : budgets.length === 0 ? (
        <EmptyState
          icon={<PiggyBank className="h-6 w-6" />}
          title="No budgets created yet"
          description="Create your first monthly budget above to monitor spending consumption and threshold alerts."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {budgets.map((b) => (
            <Card key={b.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">{b.name}</h3>
                    <Badge
                      variant={
                        b.thresholdStatus === 'exceeded'
                          ? 'danger'
                          : b.thresholdStatus === 'warning'
                          ? 'warning'
                          : 'success'
                      }
                    >
                      {b.thresholdStatus.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Scope: {b.scope.type}
                    {b.scope.value ? ` = ${b.scope.value}` : ''} · Month: {b.month}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => deleteMutation.mutate(b.id)}
                  aria-label={`Delete ${b.name}`}
                >
                  <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                </Button>
              </div>

              <div className="mt-4 space-y-2">
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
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
                <div className="flex justify-between text-xs tabular-nums text-slate-600 dark:text-slate-400">
                  <span>
                    Spent: <strong>{formatCurrency(b.currentSpending, b.currency)}</strong> (
                    {b.percentageConsumed.toFixed(1)}%)
                  </span>
                  <span>
                    Remaining: <strong>{formatCurrency(b.remainingAmount, b.currency)}</strong> /{' '}
                    {formatCurrency(b.amount, b.currency)}
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

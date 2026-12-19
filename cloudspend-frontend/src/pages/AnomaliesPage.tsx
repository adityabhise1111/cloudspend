import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Sparkles } from 'lucide-react';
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
  AnomaliesResponse,
  AnomalyItem,
  ExplainAnomalyResult,
} from '../types/api';

export function AnomaliesPage() {
  const api = useApiClient();
  const [selected, setSelected] = useState<AnomalyItem | null>(null);

  const anomaliesQuery = useQuery({
    queryKey: ['anomalies'],
    queryFn: () => api.get<AnomaliesResponse>('/anomalies'),
  });

  const explainMutation = useMutation({
    mutationFn: (anomaly: AnomalyItem) =>
      api.post<ExplainAnomalyResult>('/ai/explain-anomaly', {
        service: anomaly.service,
        date: anomaly.date,
        currency: anomaly.currency,
      }),
  });

  function handleInspect(anomaly: AnomalyItem) {
    setSelected(anomaly);
    explainMutation.mutate(anomaly);
  }

  if (anomaliesQuery.isLoading) {
    return <LoadingState label="Detecting spending anomalies..." />;
  }

  if (anomaliesQuery.isError) {
    return <ErrorAlert message={extractApiErrorMessage(anomaliesQuery.error)} />;
  }

  const data = anomaliesQuery.data;
  if (!data || !data.hasData) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-6 w-6" />}
        title="No billing data for anomaly detection"
        description="Upload a billing CSV with at least 8 days of service history to detect unusual spending increases."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Spending Anomalies</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Median + MAD over a 14-day historical window (min 7 observed days, ≥ 1.5x baseline, ≥ $5 additional cost). Latest date ({data.period?.excludedLatestDate || '—'}) excluded.
        </p>
      </div>

      {data.anomalies.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6" />}
          title="No spending anomalies detected"
          description={`Evaluated period ${formatDate(data.period?.from)} to ${formatDate(data.period?.to)}. ${data.insufficientHistoryInfo.evaluationsSkipped} service-day evaluation(s) were skipped due to fewer than ${data.insufficientHistoryInfo.minObservedHistoricalDays} historical days.`}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Anomalies List */}
          <div className="space-y-3 lg:col-span-6">
            {data.anomalies.map((a) => {
              const isSelected =
                selected?.service === a.service &&
                selected?.date === a.date &&
                selected?.currency === a.currency;
              return (
                <Card
                  key={`${a.service}-${a.date}-${a.currency}`}
                  className={`cursor-pointer p-4 transition-colors ${
                    isSelected
                      ? 'border-indigo-500 ring-1 ring-indigo-500'
                      : 'hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    onClick={() => handleInspect(a)}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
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
                        <span className="truncate font-semibold text-slate-900 dark:text-white">
                          {a.service}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        Date: {a.date} · Observed history: {a.observedHistoricalDays} days
                      </p>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        <span>Baseline: {formatCurrency(a.baselineCost, a.currency)}</span>
                        <span>Actual: {formatCurrency(a.actualCost, a.currency)}</span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                        +{formatCurrency(a.additionalCost, a.currency)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {formatPercent(a.percentageIncrease)}
                      </div>
                      <Button size="sm" variant="secondary" className="mt-2">
                        Investigate
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Investigation Panel */}
          <div className="lg:col-span-6">
            {!selected ? (
              <Card className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Select an anomaly to view its calculation breakdown, supporting billing records, and AI explanation.
              </Card>
            ) : (
              <Card>
                <CardHeader
                  title={`Investigation: ${selected.service}`}
                  subtitle={`${selected.date} · ${selected.currency}`}
                />
                <div className="space-y-5 p-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Baseline</div>
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {formatCurrency(selected.baselineCost, selected.currency)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                      <div className="text-xs text-slate-500 dark:text-slate-400">Actual</div>
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {formatCurrency(selected.actualCost, selected.currency)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-rose-50 p-3 dark:bg-rose-950/60">
                      <div className="text-xs text-rose-700 dark:text-rose-300">Additional Cost</div>
                      <div className="mt-1 text-sm font-bold text-rose-700 tabular-nums dark:text-rose-300">
                        +{formatCurrency(selected.additionalCost, selected.currency)}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                      <div className="text-xs text-slate-500 dark:text-slate-400">MAD</div>
                      <div className="mt-1 text-sm font-semibold tabular-nums">
                        {formatCurrency(selected.mad, selected.currency)}
                      </div>
                    </div>
                  </div>

                  {/* AI Explanation */}
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/40">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                        <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <span>Anomaly Explanation</span>
                      </div>
                      {explainMutation.data && (
                        <Badge variant={explainMutation.data.usedFallback ? 'neutral' : 'info'}>
                          {explainMutation.data.usedFallback ? 'Deterministic Fallback' : 'AI Summary'}
                        </Badge>
                      )}
                    </div>
                    {explainMutation.isPending ? (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Generating explanation...</p>
                    ) : explainMutation.isError ? (
                      <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                        {extractApiErrorMessage(explainMutation.error)}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                        {explainMutation.data?.explanation}
                      </p>
                    )}
                  </div>

                  {/* Supporting Records */}
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Observed Resource Contributors on {selected.date}
                    </h4>
                    <div className="mb-4 flex flex-wrap gap-2">
                      {Array.from(
                        selected.supportingRecords
                          .reduce((map, r) => {
                            const key = r.resourceId?.trim() || 'Unknown Resource';
                            map.set(key, (map.get(key) ?? 0) + r.cost);
                            return map;
                          }, new Map<string, number>())
                          .entries()
                      )
                        .slice(0, 5)
                        .map(([resId, cost]) => (
                          <Badge key={resId} variant="neutral" className="font-mono text-[11px]">
                            {resId.length > 32 ? `${resId.slice(0, 32)}…` : resId}:{' '}
                            {formatCurrency(cost, selected.currency)}
                          </Badge>
                        ))}
                    </div>

                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Top Supporting Records ({selected.supportingRecords.length})
                    </h4>
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <tr>
                            <th className="px-3 py-2 font-medium">Project / Env</th>
                            <th className="px-3 py-2 font-medium">Region</th>
                            <th className="px-3 py-2 font-medium">Resource</th>
                            <th className="px-3 py-2 text-right font-medium">Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {selected.supportingRecords.map((r) => (
                            <tr key={r.id}>
                              <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                                {r.project} / {r.environment}
                              </td>
                              <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{r.region || '—'}</td>
                              <td className="max-w-[140px] truncate px-3 py-2 text-slate-500 dark:text-slate-400">
                                {r.resourceId || r.usageType || '—'}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">
                                {formatCurrency(r.cost, r.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

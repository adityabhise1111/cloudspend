import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
import type { AnalyticsSummary } from '../types/api';
import { formatCurrency, formatDate } from '../utils/format';
import {
  calculateSimulation,
  clampNumber,
  type SimulationScope,
  type SimulationType,
} from '../utils/simulator';

export function SimulatorPage() {
  const api = useApiClient();
  const [searchParams] = useSearchParams();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [currency, setCurrency] = useState('');

  const initialType = (searchParams.get('type') as SimulationType) || 'percentage_reduction';
  const initialScope = (searchParams.get('scope') as SimulationScope) || 'service';
  const initialTarget = searchParams.get('target') || '';
  const initialPct = Number(searchParams.get('pct') || '20');

  const [simType, setSimType] = useState<SimulationType>(
    ['percentage_reduction', 'environment_shutdown', 'commitment_discount'].includes(initialType)
      ? initialType
      : 'percentage_reduction'
  );
  const [scope, setScope] = useState<SimulationScope>(
    ['overall', 'service', 'project', 'environment'].includes(initialScope)
      ? initialScope
      : 'service'
  );
  const [targetValue, setTargetValue] = useState(initialTarget);
  const [reductionPct, setReductionPct] = useState(
    Number.isFinite(initialPct) ? clampNumber(initialPct, 0, 100) : 20
  );

  // Environment Shutdown inputs
  const [currentHours, setCurrentHours] = useState(168);
  const [proposedHours, setProposedHours] = useState(120);
  const [affectedPct, setAffectedPct] = useState(80);

  // Commitment Discount inputs
  const [eligiblePct, setEligiblePct] = useState(70);
  const [discountPct, setDiscountPct] = useState(25);

  const serviceQuery = useQuery({
    queryKey: ['analytics', 'summary', 'service', from, to, currency],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', {
        groupBy: 'service',
        from: from || undefined,
        to: to || undefined,
        currency: currency || undefined,
      }),
  });

  const projectQuery = useQuery({
    queryKey: ['analytics', 'summary', 'project', from, to, currency],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', {
        groupBy: 'project',
        from: from || undefined,
        to: to || undefined,
        currency: currency || undefined,
      }),
  });

  const envQuery = useQuery({
    queryKey: ['analytics', 'summary', 'environment', from, to, currency],
    queryFn: () =>
      api.get<AnalyticsSummary>('/analytics/summary', {
        groupBy: 'environment',
        from: from || undefined,
        to: to || undefined,
        currency: currency || undefined,
      }),
  });

  const activeScopeForOptions: SimulationScope =
    simType === 'environment_shutdown'
      ? 'environment'
      : simType === 'commitment_discount'
      ? 'service'
      : scope;

  const targetOptions = useMemo(() => {
    if (activeScopeForOptions === 'service') {
      return serviceQuery.data?.groupedSpending ?? [];
    }
    if (activeScopeForOptions === 'project') {
      return projectQuery.data?.groupedSpending ?? [];
    }
    if (activeScopeForOptions === 'environment') {
      return envQuery.data?.groupedSpending ?? [];
    }
    return [];
  }, [activeScopeForOptions, serviceQuery.data, projectQuery.data, envQuery.data]);

  function handleReset() {
    setSimType('percentage_reduction');
    setScope('service');
    setReductionPct(20);
    setCurrentHours(168);
    setProposedHours(120);
    setAffectedPct(80);
    setEligiblePct(70);
    setDiscountPct(25);
    if (serviceQuery.data?.groupedSpending?.[0]) {
      setTargetValue(serviceQuery.data.groupedSpending[0].key);
    }
  }

  if (serviceQuery.isLoading) {
    return <LoadingState label="Loading billing baseline for simulation..." />;
  }

  if (serviceQuery.isError) {
    return <ErrorAlert message={extractApiErrorMessage(serviceQuery.error)} />;
  }

  const summary = serviceQuery.data;
  if (!summary || !summary.hasData) {
    return (
      <EmptyState
        icon={<SlidersHorizontal className="h-6 w-6" />}
        title="No billing data available to simulate"
        description="Upload a cloud billing CSV first so CloudSpend can use your real spending baseline for what-if simulations."
      />
    );
  }

  const activeCurrency = summary.currency || 'USD';
  const overallCost = summary.currentPeriodTotal;
  const selectedItem =
    activeScopeForOptions === 'overall'
      ? null
      : targetOptions.find((o) => o.key === targetValue) ?? targetOptions[0] ?? null;

  const selectedCost =
    activeScopeForOptions === 'overall' ? overallCost : selectedItem?.totalCost ?? 0;

  const result = calculateSimulation(
    simType === 'percentage_reduction'
      ? {
          type: 'percentage_reduction',
          overallCost,
          selectedCost,
          reductionPct,
        }
      : simType === 'environment_shutdown'
      ? {
          type: 'environment_shutdown',
          overallCost,
          environmentCost: selectedCost,
          currentHoursPerWeek: currentHours,
          proposedHoursPerWeek: proposedHours,
          affectedCostPct: affectedPct,
        }
      : {
          type: 'commitment_discount',
          overallCost,
          serviceCost: selectedCost,
          eligiblePct,
          discountPct,
        }
  );

  const selectedLabel =
    activeScopeForOptions === 'overall'
      ? 'Overall Spending'
      : selectedItem?.key || 'Selected Scope';

  const chartData = [
    {
      name: selectedLabel,
      Current: result.currentSelectedCost,
      Simulated: result.simulatedSelectedCost,
    },
    ...(activeScopeForOptions !== 'overall'
      ? [
          {
            name: 'Overall Bill',
            Current: result.currentOverallCost,
            Simulated: result.simulatedOverallCost,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            What-If Cost Simulator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Baseline period: {formatDate(summary.period?.from)} to {formatDate(summary.period?.to)} ·
            Hypothetical simulation only (does not alter stored records).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="To date"
          />
          {summary.availableCurrencies.length > 1 && (
            <select
              value={currency || activeCurrency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              aria-label="Currency"
            >
              {summary.availableCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <Button variant="secondary" size="sm" onClick={handleReset}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Simulation
          </Button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Current Overall Spending
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(result.currentOverallCost, activeCurrency)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Simulated Overall Spending
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {formatCurrency(result.simulatedOverallCost, activeCurrency)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Estimated Savings
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(result.estimatedSavings, activeCurrency)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overall Savings %
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {result.overallSavingsPct.toFixed(2)}%
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Configuration Panel */}
        <Card className="lg:col-span-5">
          <CardHeader
            title="Simulation Controls"
            subtitle="Choose a scenario and adjust parameters"
          />
          <div className="space-y-5 p-5">
            {/* Simulation Type Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {[
                { id: 'percentage_reduction', label: '% Reduction' },
                { id: 'environment_shutdown', label: 'Env Shutdown' },
                { id: 'commitment_discount', label: 'Discount' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSimType(tab.id as SimulationType)}
                  className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                    simType === tab.id
                      ? 'bg-white text-indigo-700 shadow-2xs dark:bg-slate-900 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {simType === 'percentage_reduction' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Target Scope
                  </label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as SimulationScope)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="overall">Overall Spending</option>
                    <option value="service">Service</option>
                    <option value="project">Project</option>
                    <option value="environment">Environment</option>
                  </select>
                </div>

                {scope !== 'overall' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Target {scope}
                    </label>
                    <select
                      value={selectedItem?.key || ''}
                      onChange={(e) => setTargetValue(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {targetOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.key} ({formatCurrency(opt.totalCost, activeCurrency)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>Reduction Percentage</span>
                    <span>{reductionPct}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={reductionPct}
                      onChange={(e) => setReductionPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="flex-1 accent-indigo-600"
                      aria-label="Reduction percentage slider"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={reductionPct}
                      onChange={(e) => setReductionPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      aria-label="Reduction percentage input"
                    />
                  </div>
                </div>
              </>
            )}

            {simType === 'environment_shutdown' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Environment
                  </label>
                  <select
                    value={selectedItem?.key || ''}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {targetOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.key} ({formatCurrency(opt.totalCost, activeCurrency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Current Hrs / Week
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={168}
                      value={currentHours}
                      onChange={(e) => {
                        const val = clampNumber(Number(e.target.value), 1, 168);
                        setCurrentHours(val);
                        if (proposedHours > val) setProposedHours(val);
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Proposed Hrs / Week
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={currentHours}
                      value={proposedHours}
                      onChange={(e) =>
                        setProposedHours(clampNumber(Number(e.target.value), 0, currentHours))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>Affected Spend % (Compute/Stoppable)</span>
                    <span>{affectedPct}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={affectedPct}
                      onChange={(e) => setAffectedPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="flex-1 accent-indigo-600"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={affectedPct}
                      onChange={(e) => setAffectedPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              </>
            )}

            {simType === 'commitment_discount' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Service
                  </label>
                  <select
                    value={selectedItem?.key || ''}
                    onChange={(e) => setTargetValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {targetOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.key} ({formatCurrency(opt.totalCost, activeCurrency)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>Eligible Spending %</span>
                    <span>{eligiblePct}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={eligiblePct}
                      onChange={(e) => setEligiblePct(clampNumber(Number(e.target.value), 0, 100))}
                      className="flex-1 accent-indigo-600"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={eligiblePct}
                      onChange={(e) => setEligiblePct(clampNumber(Number(e.target.value), 0, 100))}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>Assumed Discount %</span>
                    <span>{discountPct}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={discountPct}
                      onChange={(e) => setDiscountPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="flex-1 accent-indigo-600"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={discountPct}
                      onChange={(e) => setDiscountPct(clampNumber(Number(e.target.value), 0, 100))}
                      className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Assumptions Box */}
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <p className="font-semibold">Simulation Assumptions</p>
              {simType === 'percentage_reduction' && (
                <p className="mt-1">
                  Applies a flat {reductionPct}% reduction to positive spend in{' '}
                  <strong>{selectedLabel}</strong>. Negative credit records are not treated as
                  reducible expenses.
                </p>
              )}
              {simType === 'environment_shutdown' && (
                <p className="mt-1">
                  Assumes {affectedPct}% of <strong>{selectedLabel}</strong> spend scales linearly
                  with operating hours ({currentHours} → {proposedHours} hrs/wk). Storage,
                  commitments, and fixed charges may continue when compute stops.
                </p>
              )}
              {simType === 'commitment_discount' && (
                <p className="mt-1">
                  Applies a user-defined hypothetical {discountPct}% discount to {eligiblePct}% of{' '}
                  <strong>{selectedLabel}</strong> spend. These are user assumptions, not actual
                  AWS Savings Plan rates.
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* Chart & Comparison Table */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader
              title="Before vs. After Cost Comparison"
              subtitle={`Values in ${activeCurrency}`}
              action={<Badge variant="info">{result.effectiveReductionPct.toFixed(1)}% scope reduction</Badge>}
            />
            <div className="h-72 px-4 py-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v) => formatCurrency(Number(v), activeCurrency)}
                    width={85}
                  />
                  <Tooltip
                    formatter={(value) => formatCurrency(Number(value), activeCurrency)}
                  />
                  <Legend />
                  <Bar dataKey="Current" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Simulated" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card>
            <CardHeader title="Simulation Breakdown" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Metric</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      Current Overall Spending
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {formatCurrency(result.currentOverallCost, activeCurrency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      Selected ({selectedLabel}) Current Spending
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {formatCurrency(result.currentSelectedCost, activeCurrency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      Simulated ({selectedLabel}) Spending
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                      {formatCurrency(result.simulatedSelectedCost, activeCurrency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                      Estimated Savings
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {formatCurrency(result.estimatedSavings, activeCurrency)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                      Simulated Overall Spending
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-indigo-600 tabular-nums dark:text-indigo-400">
                      {formatCurrency(result.simulatedOverallCost, activeCurrency)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

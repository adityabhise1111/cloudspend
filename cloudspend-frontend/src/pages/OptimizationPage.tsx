import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Network, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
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
import type { CostAuditCategoryFinding, CostAuditResult } from '../types/api';
import { formatCurrency, formatDate } from '../utils/format';

export function OptimizationPage() {
  const api = useApiClient();
  const navigate = useNavigate();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [currency, setCurrency] = useState('');
  const [project, setProject] = useState('');
  const [environment, setEnvironment] = useState('');
  const [selected, setSelected] = useState<CostAuditCategoryFinding | null>(null);

  const auditQuery = useQuery({
    queryKey: ['analytics', 'cost-audit', startDate, endDate, currency, project, environment],
    queryFn: () =>
      api.get<CostAuditResult>('/analytics/cost-audit', {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        currency: currency || undefined,
        project: project || undefined,
        environment: environment || undefined,
      }),
  });

  if (auditQuery.isLoading) {
    return <LoadingState label="Auditing hidden network charges..." />;
  }

  if (auditQuery.isError) {
    return <ErrorAlert message={extractApiErrorMessage(auditQuery.error)} />;
  }

  const data = auditQuery.data;
  if (!data || !data.hasData) {
    return (
      <EmptyState
        icon={<Network className="h-6 w-6" />}
        title="No billing data available for cost audit"
        description="Upload a FOCUS-formatted billing CSV to inspect networking charges (NAT Gateway, Data Transfer, Load Balancers, Public IPs)."
      />
    );
  }

  const activeCurrency = data.currency || 'USD';
  const activeFinding =
    selected && data.categories.some((c) => c.category === selected.category)
      ? data.categories.find((c) => c.category === selected.category) ?? null
      : data.categories[0] ?? null;

  const comparisonData = [
    { name: 'Network Spend', value: data.summary.networkSpend, color: '#4f46e5' },
    { name: 'Other Positive Spend', value: data.summary.nonNetworkSpend, color: '#cbd5e1' },
  ];

  function handleSimulateSavings(finding: CostAuditCategoryFinding) {
    const primaryService = finding.services[0];
    if (primaryService) {
      navigate(
        `/simulator?type=percentage_reduction&scope=service&target=${encodeURIComponent(
          primaryService
        )}&pct=30`
      );
    } else {
      navigate('/simulator?type=percentage_reduction&scope=overall&pct=20');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Optimization Center — Hidden Cost Auditor
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Period: {formatDate(data.period?.from)} to {formatDate(data.period?.to)} ·{' '}
            {data.calculationBasis}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="End date"
          />
          <input
            type="text"
            placeholder="Filter project..."
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            placeholder="Filter env..."
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          {data.availableCurrencies.length > 1 && (
            <select
              value={currency || activeCurrency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {data.availableCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Positive Spend
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(data.summary.positiveTotalSpend, activeCurrency)}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Net billed: {formatCurrency(data.summary.totalSpend, activeCurrency)}
          </p>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Networking Spending
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {formatCurrency(data.summary.networkSpend, activeCurrency)}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {data.summary.creditRecordCount > 0
              ? `${data.summary.creditRecordCount} credit row(s) excluded (${formatCurrency(
                  data.summary.creditsTotal,
                  activeCurrency
                )})`
              : 'Positive network charges'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Networking Share
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {data.summary.networkSpendPercentage !== null
              ? `${data.summary.networkSpendPercentage.toFixed(2)}%`
              : 'N/A'}
          </div>
        </Card>

        <Card className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Identified Cost Categories
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {data.summary.categoriesDetected}
          </div>
        </Card>
      </div>

      {data.categories.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No networking charges detected"
          description="No NAT Gateway, Data Transfer, Load Balancer, Public IP, or VPC/VPN charges were matched in the selected billing period and filters."
        />
      ) : (
        <>
          {/* Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader
                title="Network Spending by Category"
                subtitle={`Positive charges in ${activeCurrency}`}
              />
              <div className="h-72 px-4 py-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.categories}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatCurrency(Number(v), activeCurrency)}
                      width={80}
                    />
                    <Tooltip
                      formatter={(v) => [formatCurrency(Number(v), activeCurrency), 'Cost']}
                    />
                    <Bar dataKey="cost" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader
                title="Network vs. Other Spending"
                subtitle="Share of positive billed charges"
              />
              <div className="h-72 px-4 py-4">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={comparisonData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={3}
                    >
                      {comparisonData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => formatCurrency(Number(v), activeCurrency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Findings Table */}
          <Card>
            <CardHeader
              title="Network Audit Findings"
              subtitle="Click View Details to inspect contributing resources and supporting records"
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Charge Category</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total Cost</th>
                    <th className="px-4 py-2.5 text-right font-medium">% of Spend</th>
                    <th className="px-4 py-2.5 text-right font-medium">Records</th>
                    <th className="px-4 py-2.5 font-medium">Recommendation</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.categories.map((cat) => (
                    <tr
                      key={cat.category}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        activeFinding?.category === cat.category
                          ? 'bg-indigo-50/40 dark:bg-indigo-950/30'
                          : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {cat.label}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                        {formatCurrency(cat.cost, activeCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {cat.percentageOfTotalSpend !== null
                          ? `${cat.percentageOfTotalSpend.toFixed(2)}%`
                          : 'N/A'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {cat.recordCount}
                      </td>
                      <td className="max-w-md px-4 py-3 text-slate-600 dark:text-slate-300">
                        {cat.recommendation}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelected(cat)}
                          >
                            View Details
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleSimulateSavings(cat)}
                          >
                            Simulate
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Finding Details Panel */}
          {activeFinding && (
            <Card>
              <CardHeader
                title={`Finding Details: ${activeFinding.label}`}
                subtitle={`${formatCurrency(activeFinding.cost, activeCurrency)} across ${
                  activeFinding.recordCount
                } billing record(s)`}
                action={
                  <Button size="sm" onClick={() => handleSimulateSavings(activeFinding)}>
                    Simulate Savings
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                }
              />
              <div className="space-y-5 p-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-3.5 dark:bg-slate-800/70">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Services Involved
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {activeFinding.services.map((s) => (
                        <Badge key={s}>{s}</Badge>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-3.5 dark:bg-slate-800/70">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Regions
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {activeFinding.regions.length > 0 ? (
                        activeFinding.regions.map((r) => <Badge key={r}>{r}</Badge>)
                      ) : (
                        <span className="text-xs text-slate-500">Unspecified</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-lg bg-indigo-50/70 p-3.5 dark:bg-indigo-950/40">
                    <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                      Recommended Investigation Steps
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-indigo-800 dark:text-indigo-300">
                      {activeFinding.investigationSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Top Contributing Resources
                    </h4>
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <tr>
                            <th className="px-3 py-2 font-medium">Resource ID</th>
                            <th className="px-3 py-2 text-right font-medium">Records</th>
                            <th className="px-3 py-2 text-right font-medium">Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {activeFinding.topResources.map((res) => (
                            <tr key={res.resourceId}>
                              <td className="max-w-xs truncate px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                {res.resourceId}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                                {res.recordCount}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                                {formatCurrency(res.cost, activeCurrency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Supporting Billing Records (Top {activeFinding.supportingRecords.length})
                    </h4>
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                          <tr>
                            <th className="px-3 py-2 font-medium">Date</th>
                            <th className="px-3 py-2 font-medium">Description</th>
                            <th className="px-3 py-2 text-right font-medium">Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {activeFinding.supportingRecords.map((rec) => (
                            <tr key={rec.id}>
                              <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                                {formatDate(rec.usageDate)}
                              </td>
                              <td className="max-w-xs truncate px-3 py-2 text-slate-700 dark:text-slate-300">
                                {rec.chargeDescription || rec.service}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">
                                {formatCurrency(rec.cost, rec.currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

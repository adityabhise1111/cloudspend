export type SimulationType =
  | 'percentage_reduction'
  | 'environment_shutdown'
  | 'commitment_discount';

export type SimulationScope = 'overall' | 'service' | 'project' | 'environment';

export interface PercentageReductionInput {
  type: 'percentage_reduction';
  overallCost: number;
  selectedCost: number;
  reductionPct: number;
}

export interface EnvironmentShutdownInput {
  type: 'environment_shutdown';
  overallCost: number;
  environmentCost: number;
  currentHoursPerWeek: number;
  proposedHoursPerWeek: number;
  affectedCostPct: number;
}

export interface CommitmentDiscountInput {
  type: 'commitment_discount';
  overallCost: number;
  serviceCost: number;
  eligiblePct: number;
  discountPct: number;
}

export type SimulationInput =
  | PercentageReductionInput
  | EnvironmentShutdownInput
  | CommitmentDiscountInput;

export interface SimulationResult {
  currentOverallCost: number;
  simulatedOverallCost: number;
  currentSelectedCost: number;
  simulatedSelectedCost: number;
  estimatedSavings: number;
  overallSavingsPct: number;
  effectiveReductionPct: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round4(value: number): number {
  return Number(value.toFixed(4));
}

export function calculateSimulation(input: SimulationInput): SimulationResult {
  const safeOverall = Number.isFinite(input.overallCost) ? input.overallCost : 0;

  let selectedCost: number;
  let savings: number;

  if (input.type === 'percentage_reduction') {
    selectedCost = Number.isFinite(input.selectedCost) ? input.selectedCost : 0;
    const pct = clampNumber(input.reductionPct, 0, 100) / 100;
    // Negative credit balances are not treated as reducible expenses.
    const reducible = Math.max(0, selectedCost);
    savings = reducible * pct;
  } else if (input.type === 'environment_shutdown') {
    selectedCost = Number.isFinite(input.environmentCost) ? input.environmentCost : 0;
    const currentHours = clampNumber(input.currentHoursPerWeek, 1, 168);
    const proposedHours = clampNumber(input.proposedHoursPerWeek, 0, currentHours);
    const affectedPct = clampNumber(input.affectedCostPct, 0, 100) / 100;
    const operatingReduction = (currentHours - proposedHours) / currentHours;
    const reducible = Math.max(0, selectedCost);
    savings = reducible * affectedPct * operatingReduction;
  } else {
    selectedCost = Number.isFinite(input.serviceCost) ? input.serviceCost : 0;
    const eligiblePct = clampNumber(input.eligiblePct, 0, 100) / 100;
    const discountPct = clampNumber(input.discountPct, 0, 100) / 100;
    const reducible = Math.max(0, selectedCost);
    savings = reducible * eligiblePct * discountPct;
  }

  const reducibleOverall = Math.max(0, safeOverall);
  savings = Math.min(savings, reducibleOverall);

  const simulatedSelectedCost =
    selectedCost >= 0 ? Math.max(0, selectedCost - savings) : selectedCost;
  const simulatedOverallCost =
    safeOverall >= 0 ? Math.max(0, safeOverall - savings) : safeOverall;
  const overallSavingsPct =
    safeOverall > 0 ? (savings / safeOverall) * 100 : 0;
  const effectiveReductionPct =
    selectedCost > 0 ? (savings / selectedCost) * 100 : 0;

  return {
    currentOverallCost: round4(safeOverall),
    simulatedOverallCost: round4(simulatedOverallCost),
    currentSelectedCost: round4(selectedCost),
    simulatedSelectedCost: round4(simulatedSelectedCost),
    estimatedSavings: round4(savings),
    overallSavingsPct: Number(overallSavingsPct.toFixed(2)),
    effectiveReductionPct: Number(effectiveReductionPct.toFixed(2)),
  };
}

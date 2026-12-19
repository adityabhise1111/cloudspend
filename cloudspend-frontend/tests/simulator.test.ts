import { describe, expect, it } from 'vitest';
import { calculateSimulation } from '../src/utils/simulator';

describe('What-If Cost Simulator Calculations', () => {
  it('calculates percentage reduction accurately', () => {
    const res = calculateSimulation({
      type: 'percentage_reduction',
      overallCost: 2500,
      selectedCost: 1000,
      reductionPct: 30,
    });
    expect(res.estimatedSavings).toBe(300);
    expect(res.simulatedSelectedCost).toBe(700);
    expect(res.simulatedOverallCost).toBe(2200);
    expect(res.overallSavingsPct).toBe(12);
  });

  it('handles 0% and 100% reductions and clamps out-of-range inputs', () => {
    const zero = calculateSimulation({
      type: 'percentage_reduction',
      overallCost: 500,
      selectedCost: 200,
      reductionPct: 0,
    });
    expect(zero.estimatedSavings).toBe(0);
    expect(zero.simulatedOverallCost).toBe(500);

    const full = calculateSimulation({
      type: 'percentage_reduction',
      overallCost: 500,
      selectedCost: 200,
      reductionPct: 150,
    });
    expect(full.estimatedSavings).toBe(200);
    expect(full.simulatedSelectedCost).toBe(0);
    expect(full.simulatedOverallCost).toBe(300);
  });

  it('does not treat negative credits as reducible expenses', () => {
    const res = calculateSimulation({
      type: 'percentage_reduction',
      overallCost: 100,
      selectedCost: -25,
      reductionPct: 50,
    });
    expect(res.estimatedSavings).toBe(0);
    expect(res.simulatedOverallCost).toBe(100);
  });

  it('calculates environment shutdown savings accurately', () => {
    const res = calculateSimulation({
      type: 'environment_shutdown',
      overallCost: 1000,
      environmentCost: 400,
      currentHoursPerWeek: 168,
      proposedHoursPerWeek: 84, // 50% time reduction
      affectedCostPct: 50,
    });
    expect(res.estimatedSavings).toBe(100);
    expect(res.simulatedSelectedCost).toBe(300);
    expect(res.simulatedOverallCost).toBe(900);
    expect(res.overallSavingsPct).toBe(10);
  });

  it('calculates commitment discount simulation accurately', () => {
    const res = calculateSimulation({
      type: 'commitment_discount',
      overallCost: 1000,
      serviceCost: 500,
      eligiblePct: 80,
      discountPct: 25,
    });
    expect(res.estimatedSavings).toBe(100);
    expect(res.simulatedOverallCost).toBe(900);
  });
});

import { describe, expect, it } from 'vitest';
import { computeCostDriversFromMaps } from '../src/services/costDriver.service';

describe('Cost Driver Analysis Calculations', () => {
  it('reconciles group differences with overall difference and handles newly/no-longer observed groups', () => {
    const prev = new Map<string, number>([
      ['EC2', 100],
      ['S3', 50],
      ['LegacyDB', 30],
    ]);
    const curr = new Map<string, number>([
      ['EC2', 250],
      ['S3', 20],
      ['NewAI', 80],
    ]);

    const { summary, drivers } = computeCostDriversFromMaps(prev, curr);

    expect(summary.previousCost).toBe(180);
    expect(summary.currentCost).toBe(350);
    expect(summary.difference).toBe(170);

    const sumOfDriverDiffs = drivers.reduce((acc, d) => acc + d.difference, 0);
    expect(sumOfDriverDiffs).toBeCloseTo(summary.difference, 4);

    const ec2 = drivers.find((d) => d.name === 'EC2')!;
    expect(ec2.classification).toBe('increased');
    expect(ec2.difference).toBe(150);
    expect(ec2.percentageChange).toBe(150);

    const s3 = drivers.find((d) => d.name === 'S3')!;
    expect(s3.classification).toBe('decreased');
    expect(s3.difference).toBe(-30);

    const newAi = drivers.find((d) => d.name === 'NewAI')!;
    expect(newAi.classification).toBe('newly_observed');
    expect(newAi.percentageChange).toBeNull(); // never Infinity or NaN

    const legacy = drivers.find((d) => d.name === 'LegacyDB')!;
    expect(legacy.classification).toBe('no_longer_observed');
    expect(legacy.difference).toBe(-30);
  });

  it('returns null contributionPercentage when overall net difference is zero', () => {
    const prev = new Map<string, number>([['A', 50], ['B', 50]]);
    const curr = new Map<string, number>([['A', 70], ['B', 30]]);
    const { summary, drivers } = computeCostDriversFromMaps(prev, curr);

    expect(summary.difference).toBe(0);
    expect(drivers.every((d) => d.contributionPercentage === null)).toBe(true);
  });
});

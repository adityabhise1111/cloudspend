import { describe, expect, it } from 'vitest';
import {
  computeMad,
  computeMedian,
  DailyServiceSpendPoint,
  detectAnomaliesFromSeries,
} from '../src/modules/anomalies/anomaly.algorithm';

describe('Anomaly Detection Algorithm (Median + MAD)', () => {
  it('computes median and MAD accurately', () => {
    const values = [10, 12, 11, 13, 10, 11, 12];
    const med = computeMedian(values);
    const mad = computeMad(values, med);
    expect(med).toBe(11);
    expect(mad).toBe(1);
  });

  it('skips evaluations with fewer than 7 observed historical days', () => {
    const points: DailyServiceSpendPoint[] = [];
    for (let d = 1; d <= 6; d++) {
      points.push({
        service: 'Amazon EC2',
        currency: 'USD',
        date: `2024-09-0${d}`,
        totalCost: 10,
        recordCount: 1,
      });
    }
    points.push({
      service: 'Amazon EC2',
      currency: 'USD',
      date: '2024-09-07',
      totalCost: 100,
      recordCount: 1,
    });

    const result = detectAnomaliesFromSeries(points, {
      latestDatasetDate: '2024-09-08',
    });

    expect(result.anomalies).toHaveLength(0);
    expect(result.insufficientHistoryEvaluations).toBeGreaterThan(0);
  });

  it('detects a clear spike >= 1.5x baseline and >= $5 additional cost, excluding latest date', () => {
    const points: DailyServiceSpendPoint[] = [];
    for (let d = 1; d <= 10; d++) {
      points.push({
        service: 'Amazon Elastic Compute Cloud',
        currency: 'USD',
        date: `2024-09-${String(d).padStart(2, '0')}`,
        totalCost: d === 9 ? 45 : 10,
        recordCount: 2,
      });
    }
    // Add a spike on the latest date (2024-09-10) to verify it is excluded
    points[9].totalCost = 99;

    const result = detectAnomaliesFromSeries(points, {
      latestDatasetDate: '2024-09-10',
    });

    expect(result.anomalies).toHaveLength(1);
    expect(result.anomalies[0]).toMatchObject({
      service: 'Amazon Elastic Compute Cloud',
      date: '2024-09-09',
      baselineCost: 10,
      actualCost: 45,
      additionalCost: 35,
      severity: 'high',
    });
  });

  it('does not flag small spikes below $5 additional cost', () => {
    const points: DailyServiceSpendPoint[] = [];
    for (let d = 1; d <= 9; d++) {
      points.push({
        service: 'Amazon S3',
        currency: 'USD',
        date: `2024-09-0${d}`,
        totalCost: d === 8 ? 3.5 : 1.0,
        recordCount: 1,
      });
    }

    const result = detectAnomaliesFromSeries(points, {
      latestDatasetDate: '2024-09-09',
    });

    expect(result.anomalies).toHaveLength(0);
  });

  it('suppresses normal variation when historical MAD is high', () => {
    const costs = [2, 30, 3, 29, 4, 28, 15]; // median 15, MAD 13 -> 15 + 2*13 = 41
    const points: DailyServiceSpendPoint[] = costs.map((c, idx) => ({
      service: 'AWS Lambda',
      currency: 'USD',
      date: `2024-09-${String(idx + 1).padStart(2, '0')}`,
      totalCost: c,
      recordCount: 1,
    }));
    points.push({
      service: 'AWS Lambda',
      currency: 'USD',
      date: '2024-09-08',
      totalCost: 25, // 25 >= 15*1.5 (22.5) and +$10, but < 15 + 2*13 (41)
      recordCount: 1,
    });
    points.push({
      service: 'AWS Lambda',
      currency: 'USD',
      date: '2024-09-09',
      totalCost: 12,
      recordCount: 1,
    });

    const result = detectAnomaliesFromSeries(points, {
      latestDatasetDate: '2024-09-09',
    });

    expect(result.anomalies).toHaveLength(0);
  });
});

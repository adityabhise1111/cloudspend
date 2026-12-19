import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { classifyNetworkCharge } from '../src/services/costAudit.service';
import { streamCsvBatches } from '../src/utils/csvParser';

describe('Hidden Network Cost Classifier', () => {
  it('prioritizes specific rules before generic rules without double counting', () => {
    expect(
      classifyNetworkCharge({
        service: 'Amazon Elastic Compute Cloud',
        chargeDescription: '$0.045 per GB Data Transfer through NAT Gateway',
        resourceId: 'arn:aws:ec2:us-west-2:123:natgateway/nat-0abc',
      })
    ).toBe('nat_gateway');

    expect(
      classifyNetworkCharge({
        service: 'Elastic Load Balancing',
        usageType: 'LCU-Hours',
        chargeDescription: '$0.008 per used Application load balancer capacity unit-hour',
      })
    ).toBe('load_balancer');

    expect(
      classifyNetworkCharge({
        service: 'Amazon EC2',
        chargeDescription: '$0.01 per GB Inter-AZ data transfer',
      })
    ).toBe('cross_az_transfer');

    expect(
      classifyNetworkCharge({
        service: 'Amazon EC2',
        chargeDescription: '$0.02 per GB Data transfer from US East to EU Frankfurt',
      })
    ).toBe('cross_region_transfer');

    expect(
      classifyNetworkCharge({
        service: 'Amazon EC2',
        chargeDescription: '$0.005 per In-use public IPv4 address per hour',
      })
    ).toBe('public_ip');

    expect(
      classifyNetworkCharge({
        service: 'Amazon Simple Queue Service',
        chargeDescription: '$0.40 per million standard requests',
      })
    ).toBeNull();
  });

  it('classifies network charges from focus_sample.csv accurately', async () => {
    const csvPath = path.resolve(__dirname, 'fixtures/aws-cur/focus_sample.csv');
    const buf = fs.readFileSync(csvPath);
    const counts: Record<string, number> = {};

    await streamCsvBatches(buf, 1000, async (batch) => {
      for (const row of batch) {
        const cat = classifyNetworkCharge(row);
        if (cat) {
          counts[cat] = (counts[cat] || 0) + 1;
        }
      }
    });

    const totalClassified = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(totalClassified).toBeGreaterThan(100);
    expect(counts.load_balancer).toBeGreaterThan(0);
    expect(counts.nat_gateway).toBeGreaterThan(0);
  });
});

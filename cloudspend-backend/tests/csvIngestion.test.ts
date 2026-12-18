import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { previewCsvBuffer, streamCsvBatches } from '../src/modules/billing/csvParser';
import { detectCsvSchema } from '../src/modules/billing/schemaDetector';

describe('CSV Schema Detection & FOCUS Ingestion', () => {
  it('detects FOCUS schema from required headers', () => {
    const result = detectCsvSchema([
      'Id',
      'BilledCost',
      'BillingCurrency',
      'ServiceName',
      'ChargePeriodStart',
    ]);
    expect(result.schema).toBe('focus');
    expect(result.sourceCostField).toBe('BilledCost');
  });

  it('detects AWS CUR schema from verified native CUR headers', () => {
    const result = detectCsvSchema([
      'lineItem/UnblendedCost',
      'lineItem/CurrencyCode',
      'lineItem/ProductCode',
      'lineItem/UsageStartDate',
    ]);
    expect(result.schema).toBe('aws_cur');
    expect(result.sourceCostField).toBe('lineItem/UnblendedCost');
  });

  it('rejects unsupported CSV headers', () => {
    expect(() => detectCsvSchema(['foo', 'bar', 'cost'])).toThrow(/Unsupported CSV schema/);
  });

  it('previews focus_sample.csv accurately (1000 rows, USD, negative costs, tags)', async () => {
    const csvPath = path.resolve(__dirname, 'fixtures/aws-cur/focus_sample.csv');
    const buffer = fs.readFileSync(csvPath);
    const preview = await previewCsvBuffer(buffer);

    expect(preview.detectedSchema).toBe('focus');
    expect(preview.totalRows).toBe(1000);
    expect(preview.validRows).toBe(1000);
    expect(preview.rejectedRows).toBe(0);
    expect(preview.previewRecords.length).toBe(50);
    expect(preview.currencySummary).toHaveLength(1);
    expect(preview.currencySummary[0].currency).toBe('USD');
    expect(preview.currencySummary[0].totalCost).toBeCloseTo(20.5202, 2);
    expect(preview.warnings.some((w) => w.includes('negative costs'))).toBe(true);
    expect(preview.warnings.some((w) => w.includes('Untagged'))).toBe(true);
  });

  it('handles invalid costs, negative costs, multiple currencies, and missing/malformed tags', async () => {
    const csv = [
      'Id,BilledCost,BillingCurrency,ServiceName,ChargePeriodStart,Tags',
      'id-1,12.50,USD,Amazon EC2,2024-09-01 00:00:00,"{""application"":""AppA"",""environment"":""prod""}"',
      'id-2,-3.00,USD,Amazon EC2,2024-09-02 00:00:00,NULL',
      'id-3,not-a-number,USD,Amazon S3,2024-09-02 00:00:00,{}',
      'id-4,15.00,EUR,Azure VM,2024-09-03 00:00:00,"{malformed-json"',
    ].join('\n');

    const preview = await previewCsvBuffer(Buffer.from(csv, 'utf8'));
    expect(preview.totalRows).toBe(4);
    expect(preview.validRows).toBe(3);
    expect(preview.rejectedRows).toBe(1);
    expect(preview.rejectionSample[0].rowNumber).toBe(3);
    expect(preview.currencySummary).toEqual(
      expect.arrayContaining([
        { currency: 'USD', totalCost: 9.5, recordCount: 2 },
        { currency: 'EUR', totalCost: 15, recordCount: 1 },
      ])
    );
    expect(preview.previewRecords[1].project).toBe('Untagged');
    expect(preview.previewRecords[1].environment).toBe('Untagged');
    expect(preview.previewRecords[2].project).toBe('Untagged');
  });

  it('preserves repeated identical rows without stable Id using occurrence counter', async () => {
    const csv = [
      'BilledCost,BillingCurrency,ServiceName,ChargePeriodStart',
      '5.00,USD,Amazon EC2,2024-09-01 00:00:00',
      '5.00,USD,Amazon EC2,2024-09-01 00:00:00',
    ].join('\n');

    const collectedKeys: string[] = [];
    await streamCsvBatches(Buffer.from(csv, 'utf8'), 100, async (batch) => {
      for (const row of batch) {
        collectedKeys.push(row.dedupeKey);
      }
    });

    expect(collectedKeys).toHaveLength(2);
    expect(collectedKeys[0]).not.toBe(collectedKeys[1]);
    expect(collectedKeys[0]).toMatch(/:occ:1$/);
    expect(collectedKeys[1]).toMatch(/:occ:2$/);
  });
});

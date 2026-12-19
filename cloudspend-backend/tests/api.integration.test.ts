import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const USER_A = `test-user-a-${Date.now()}`;
const USER_B = `test-user-b-${Date.now()}`;

vi.mock('@clerk/express', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@clerk/express')>();
  return {
    ...actual,
    verifyToken: vi.fn(async (token: string) => {
      if (token === 'token-user-a') return { sub: USER_A };
      if (token === 'token-user-b') return { sub: USER_B };
      throw new Error('Invalid token');
    }),
  };
});

import { createApp } from '../src/app';
import { connectToDB, disconnectFromDB } from '../src/db/db';
import { BillingRecordModel } from '../src/model/billingRecord.model';
import { BudgetModel } from '../src/model/budget.model';
import { ImportModel } from '../src/model/import.model';

const app = createApp();

function buildFocusAnomalyCsv(): Buffer {
  const header =
    'Id,BilledCost,BillingCurrency,ServiceName,ChargePeriodStart,BillingPeriodStart,BillingPeriodEnd,ResourceId,RegionName,ProviderName,Tags';
  const rows: string[] = [header];

  // August 2024 baseline data for previous-period comparison
  rows.push(
    `aug-1,20.00,USD,Amazon Elastic Compute Cloud,2024-08-15 00:00:00,2024-08-01 00:00:00,2024-09-01 00:00:00,i-aug1,us-east-1,AWS,"{""application"":""CoreAPI"",""environment"":""prod""}"`
  );

  // September 2024: 10 days of ~$10/day EC2, with a $45 spike on 2024-09-09, and normal $10 on 2024-09-10 (latest)
  for (let day = 1; day <= 10; day++) {
    const dd = String(day).padStart(2, '0');
    const cost = day === 9 ? '45.00' : '10.00';
    rows.push(
      `sep-ec2-${day},${cost},USD,Amazon Elastic Compute Cloud,2024-09-${dd} 12:00:00,2024-09-01 00:00:00,2024-10-01 00:00:00,i-ec2-${day},us-west-2,AWS,"{""application"":""CoreAPI"",""environment"":""prod""}"`
    );
  }

  return Buffer.from(rows.join('\n'), 'utf8');
}

describe('CloudSpend REST API Integration Tests', () => {
  let sampleImportId = '';
  let anomalyImportId = '';
  let budgetId = '';

  beforeAll(async () => {
    await connectToDB();
  });

  afterAll(async () => {
    await BillingRecordModel.deleteMany({ userId: { $in: [USER_A, USER_B] } });
    await ImportModel.deleteMany({ userId: { $in: [USER_A, USER_B] } });
    await BudgetModel.deleteMany({ userId: { $in: [USER_A, USER_B] } });
    await disconnectFromDB();
  });

  it('GET /health returns 200 ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  it('rejects unauthorized requests with 401', async () => {
    const res = await request(app).get('/api/v1/analytics/summary');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('previews and imports focus_sample.csv and handles duplicate re-import', async () => {
    const csvPath = path.resolve(__dirname, 'fixtures/aws-cur/focus_sample.csv');

    const previewRes = await request(app)
      .post('/api/v1/billing/preview')
      .set('Authorization', 'Bearer token-user-a')
      .attach('file', csvPath);

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.detectedSchema).toBe('focus');
    expect(previewRes.body.data.validRows).toBe(1000);

    const importRes = await request(app)
      .post('/api/v1/billing/import')
      .set('Authorization', 'Bearer token-user-a')
      .attach('file', csvPath);

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.insertedRows).toBe(1000);
    expect(importRes.body.data.duplicateRows).toBe(0);
    sampleImportId = importRes.body.data.importId;

    const dupRes = await request(app)
      .post('/api/v1/billing/import')
      .set('Authorization', 'Bearer token-user-a')
      .attach('file', csvPath);

    expect(dupRes.status).toBe(201);
    expect(dupRes.body.data.insertedRows).toBe(0);
    expect(dupRes.body.data.duplicateRows).toBe(1000);
  });

  it('imports anomaly CSV, computes analytics, detects EC2 spike, and explains it with fallback', async () => {
    const csvBuffer = buildFocusAnomalyCsv();

    const importRes = await request(app)
      .post('/api/v1/billing/import')
      .set('Authorization', 'Bearer token-user-a')
      .attach('file', csvBuffer, 'anomaly_test.csv');

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.insertedRows).toBe(11);
    anomalyImportId = importRes.body.data.importId;

    const analyticsRes = await request(app)
      .get('/api/v1/analytics/summary?groupBy=service')
      .set('Authorization', 'Bearer token-user-a');

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.hasData).toBe(true);
    expect(analyticsRes.body.data.currency).toBe('USD');
    expect(analyticsRes.body.data.previousPeriodTotal).toBe(20);

    const auditRes = await request(app)
      .get('/api/v1/analytics/cost-audit')
      .set('Authorization', 'Bearer token-user-a');

    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.hasData).toBe(true);
    expect(auditRes.body.data.summary.networkSpend).toBeGreaterThan(0);
    expect(auditRes.body.data.categories.length).toBeGreaterThan(0);

    const driversRes = await request(app)
      .get('/api/v1/analytics/cost-drivers?groupBy=service')
      .set('Authorization', 'Bearer token-user-a');

    expect(driversRes.status).toBe(200);
    expect(driversRes.body.data.hasData).toBe(true);
    expect(driversRes.body.data.drivers.length).toBeGreaterThan(0);

    const drillRes = await request(app)
      .get('/api/v1/analytics/cost-drivers?groupBy=resourceId&service=Amazon%20Elastic%20Compute%20Cloud')
      .set('Authorization', 'Bearer token-user-a');

    expect(drillRes.status).toBe(200);
    expect(drillRes.body.data.groupBy).toBe('resourceId');

    const badDriverRes = await request(app)
      .get('/api/v1/analytics/cost-drivers?groupBy=invalidField')
      .set('Authorization', 'Bearer token-user-a');
    expect(badDriverRes.status).toBe(400);

    const anomalyRes = await request(app)
      .get('/api/v1/anomalies')
      .set('Authorization', 'Bearer token-user-a');

    expect(anomalyRes.status).toBe(200);
    const ec2Anomaly = anomalyRes.body.data.anomalies.find(
      (a: { service: string; date: string }) =>
        a.service === 'Amazon Elastic Compute Cloud' && a.date === '2024-09-09'
    );
    expect(ec2Anomaly).toBeDefined();
    expect(ec2Anomaly.additionalCost).toBeGreaterThanOrEqual(30);
    expect(ec2Anomaly.supportingRecords.length).toBeGreaterThan(0);

    const explainRes = await request(app)
      .post('/api/v1/ai/explain-anomaly')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        service: 'Amazon Elastic Compute Cloud',
        date: '2024-09-09',
        currency: 'USD',
      });

    expect(explainRes.status).toBe(200);
    expect(explainRes.body.data.explanation).toBeTruthy();
    expect(explainRes.body.data.metrics.actualCost).toBeGreaterThan(40);

    const askRes = await request(app)
      .post('/api/v1/ai/ask')
      .set('Authorization', 'Bearer token-user-a')
      .send({ questionType: 'top_service' });

    expect(askRes.status).toBe(200);
    expect(askRes.body.data.answer).toBeTruthy();

    const chatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', 'Bearer token-user-a')
      .send({ message: 'What is my biggest spending concern?' });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.reply).toBeTruthy();
    expect(chatRes.body.data.hasData).toBe(true);

    const invalidChatRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', 'Bearer token-user-a')
      .send({ message: '   ' });

    expect(invalidChatRes.status).toBe(400);
  });

  it('creates, lists with latest dataset month, and deletes budgets', async () => {
    const createRes = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', 'Bearer token-user-a')
      .send({
        name: 'Prod EC2 Budget',
        amount: 100,
        currency: 'USD',
        period: 'monthly',
        scope: { type: 'environment', value: 'prod' },
      });

    expect(createRes.status).toBe(201);
    budgetId = createRes.body.data.id;

    const listRes = await request(app)
      .get('/api/v1/budgets')
      .set('Authorization', 'Bearer token-user-a');

    expect(listRes.status).toBe(200);
    expect(listRes.body.meta.month).toBe('2024-09');
    expect(listRes.body.data[0].thresholdStatus).toBe('exceeded');

    const delRes = await request(app)
      .delete(`/api/v1/budgets/${budgetId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(delRes.status).toBe(200);
  });

  it('enforces cross-user data isolation', async () => {
    const importsRes = await request(app)
      .get('/api/v1/billing/imports')
      .set('Authorization', 'Bearer token-user-b');
    expect(importsRes.status).toBe(200);
    expect(importsRes.body.data).toHaveLength(0);

    const delRes = await request(app)
      .delete(`/api/v1/billing/imports/${sampleImportId}`)
      .set('Authorization', 'Bearer token-user-b');
    expect(delRes.status).toBe(404);
  });

  it('deletes user imports and associated billing records', async () => {
    const del1 = await request(app)
      .delete(`/api/v1/billing/imports/${sampleImportId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(del1.status).toBe(200);
    expect(del1.body.data.deletedRecordsCount).toBe(1000);

    const del2 = await request(app)
      .delete(`/api/v1/billing/imports/${anomalyImportId}`)
      .set('Authorization', 'Bearer token-user-a');
    expect(del2.status).toBe(200);
    expect(del2.body.data.deletedRecordsCount).toBe(11);
  });
});

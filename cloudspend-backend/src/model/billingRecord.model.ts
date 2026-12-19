import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IBillingRecord extends Document {
  userId: string;
  importId: Types.ObjectId;
  usageDate: Date;
  service: string;
  usageType: string;
  resourceId: string;
  cost: number;
  currency: string;
  project: string;
  environment: string;
  businessUnit: string;
  region: string;
  provider: string;
  chargeCategory: string;
  chargeDescription: string;
  tags: Record<string, string>;
  dedupeKey: string;
}

const billingRecordSchema = new Schema<IBillingRecord>({
  userId: { type: String, required: true },
  importId: { type: Schema.Types.ObjectId, ref: 'Import', required: true },
  usageDate: { type: Date, required: true },
  service: { type: String, required: true },
  usageType: { type: String, default: '' },
  resourceId: { type: String, default: '' },
  cost: { type: Number, required: true },
  currency: { type: String, required: true },
  project: { type: String, required: true, default: 'Untagged' },
  environment: { type: String, required: true, default: 'Untagged' },
  businessUnit: { type: String, default: 'Untagged' },
  region: { type: String, default: '' },
  provider: { type: String, default: '' },
  chargeCategory: { type: String, default: '' },
  chargeDescription: { type: String, default: '' },
  tags: { type: Map, of: String, default: {} },
  dedupeKey: { type: String, required: true },
});

billingRecordSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
billingRecordSchema.index({ userId: 1, usageDate: 1, service: 1 });
billingRecordSchema.index({ importId: 1 });
billingRecordSchema.index({ userId: 1, currency: 1, usageDate: 1 });

export const BillingRecordModel = mongoose.model<IBillingRecord>(
  'BillingRecord',
  billingRecordSchema
);

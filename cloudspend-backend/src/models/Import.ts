import mongoose, { Document, Schema } from 'mongoose';

export type ImportStatus = 'processing' | 'completed' | 'failed';
export type SourceSchema = 'focus' | 'aws_cur';

export interface IRejectionSample {
  rowNumber: number;
  reason: string;
}

export interface ICurrencySummary {
  currency: string;
  totalCost: number;
  recordCount: number;
}

export interface IImport extends Document {
  userId: string;
  fileName: string;
  status: ImportStatus;
  periodStart: Date | null;
  periodEnd: Date | null;
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  rejectedRows: number;
  rejectionSample: IRejectionSample[];
  currencySummary: ICurrencySummary[];
  sourceSchema: SourceSchema;
  sourceCostField: string;
  createdAt: Date;
}

const rejectionSampleSchema = new Schema<IRejectionSample>(
  {
    rowNumber: { type: Number, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const currencySummarySchema = new Schema<ICurrencySummary>(
  {
    currency: { type: String, required: true },
    totalCost: { type: Number, required: true },
    recordCount: { type: Number, required: true },
  },
  { _id: false }
);

const importSchema = new Schema<IImport>(
  {
    userId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    status: {
      type: String,
      enum: ['processing', 'completed', 'failed'],
      default: 'processing',
      required: true,
    },
    periodStart: { type: Date, default: null },
    periodEnd: { type: Date, default: null },
    totalRows: { type: Number, default: 0 },
    insertedRows: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    rejectedRows: { type: Number, default: 0 },
    rejectionSample: { type: [rejectionSampleSchema], default: [] },
    currencySummary: { type: [currencySummarySchema], default: [] },
    sourceSchema: {
      type: String,
      enum: ['focus', 'aws_cur'],
      required: true,
    },
    sourceCostField: { type: String, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

importSchema.index({ userId: 1, createdAt: -1 });

export const ImportModel = mongoose.model<IImport>('Import', importSchema);

import mongoose, { Document, Schema } from 'mongoose';

export type BudgetScopeType = 'overall' | 'service' | 'project' | 'environment';

export interface IBudgetScope {
  type: BudgetScopeType;
  value?: string;
}

export interface IBudget extends Document {
  userId: string;
  name: string;
  amount: number;
  currency: string;
  period: 'monthly';
  scope: IBudgetScope;
  createdAt: Date;
}

const budgetScopeSchema = new Schema<IBudgetScope>(
  {
    type: {
      type: String,
      enum: ['overall', 'service', 'project', 'environment'],
      default: 'overall',
      required: true,
    },
    value: { type: String, default: undefined },
  },
  { _id: false }
);

const budgetSchema = new Schema<IBudget>(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, required: true, uppercase: true, default: 'USD' },
    period: { type: String, enum: ['monthly'], default: 'monthly', required: true },
    scope: { type: budgetScopeSchema, required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

budgetSchema.index({ userId: 1, createdAt: -1 });

export const BudgetModel = mongoose.model<IBudget>('Budget', budgetSchema);

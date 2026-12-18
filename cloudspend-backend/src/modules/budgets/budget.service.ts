import mongoose from 'mongoose';
import { BillingRecordModel } from '../../models/BillingRecord';
import { BudgetModel, BudgetScopeType, IBudgetScope } from '../../models/Budget';
import { AppError } from '../../utils/apiResponse';
import {
  getLatestDatasetDate,
  getMonthRangeUtc,
  parseMonthString,
} from '../../utils/datePeriod';

export type BudgetThresholdStatus = 'ok' | 'warning' | 'exceeded';

export interface CreateBudgetInput {
  name: string;
  amount: number;
  currency: string;
  period: 'monthly';
  scope: IBudgetScope;
}

export interface BudgetStatusItem {
  id: string;
  name: string;
  amount: number;
  currency: string;
  period: 'monthly';
  scope: IBudgetScope;
  month: string;
  currentSpending: number;
  remainingAmount: number;
  percentageConsumed: number;
  thresholdStatus: BudgetThresholdStatus;
  createdAt: Date;
}

export function computeBudgetThresholdStatus(
  amount: number,
  currentSpending: number
): {
  remainingAmount: number;
  percentageConsumed: number;
  thresholdStatus: BudgetThresholdStatus;
} {
  const remainingAmount = Number((amount - currentSpending).toFixed(4));
  const percentageConsumed =
    amount > 0 ? Number(((currentSpending / amount) * 100).toFixed(2)) : 0;

  let thresholdStatus: BudgetThresholdStatus = 'ok';
  if (percentageConsumed >= 100) {
    thresholdStatus = 'exceeded';
  } else if (percentageConsumed >= 80) {
    thresholdStatus = 'warning';
  }

  return {
    remainingAmount,
    percentageConsumed,
    thresholdStatus,
  };
}

export async function createBudget(userId: string, input: CreateBudgetInput) {
  if (input.scope.type !== 'overall' && !input.scope.value?.trim()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `Budget scope value is required when scope.type is "${input.scope.type}"`
    );
  }

  const budget = await BudgetModel.create({
    userId,
    name: input.name.trim(),
    amount: input.amount,
    currency: input.currency.toUpperCase(),
    period: input.period,
    scope: {
      type: input.scope.type,
      value: input.scope.type === 'overall' ? undefined : input.scope.value?.trim(),
    },
  });

  return {
    id: budget._id.toString(),
    name: budget.name,
    amount: budget.amount,
    currency: budget.currency,
    period: budget.period,
    scope: budget.scope,
    createdAt: budget.createdAt,
  };
}

function buildScopeMatch(scope: { type: BudgetScopeType; value?: string }) {
  if (scope.type === 'service' && scope.value) {
    return { service: scope.value };
  }
  if (scope.type === 'project' && scope.value) {
    return { project: scope.value };
  }
  if (scope.type === 'environment' && scope.value) {
    return { environment: scope.value };
  }
  return {};
}

export async function listBudgetsWithStatus(
  userId: string,
  monthParam?: string
): Promise<{ month: string; budgets: BudgetStatusItem[] }> {
  let targetYear: number;
  let targetMonthIndex0: number;

  if (monthParam) {
    const parsed = parseMonthString(monthParam);
    targetYear = parsed.year;
    targetMonthIndex0 = parsed.monthIndex0;
  } else {
    const latestDate = await getLatestDatasetDate(userId);
    const refDate = latestDate ?? new Date();
    targetYear = refDate.getUTCFullYear();
    targetMonthIndex0 = refDate.getUTCMonth();
  }

  const { start, end } = getMonthRangeUtc(targetYear, targetMonthIndex0);
  const monthLabel = `${targetYear}-${String(targetMonthIndex0 + 1).padStart(2, '0')}`;

  const budgets = await BudgetModel.find({ userId }).sort({ createdAt: -1 }).lean();

  const statuses: BudgetStatusItem[] = await Promise.all(
    budgets.map(async (b) => {
      const matchFilter: Record<string, unknown> = {
        userId,
        currency: b.currency,
        usageDate: { $gte: start, $lte: end },
        ...buildScopeMatch(b.scope),
      };

      const agg = await BillingRecordModel.aggregate<{ total: number }>([
        { $match: matchFilter },
        { $group: { _id: null, total: { $sum: '$cost' } } },
      ]);

      const currentSpending = Number((agg[0]?.total ?? 0).toFixed(4));
      const { remainingAmount, percentageConsumed, thresholdStatus } =
        computeBudgetThresholdStatus(b.amount, currentSpending);

      return {
        id: b._id.toString(),
        name: b.name,
        amount: b.amount,
        currency: b.currency,
        period: b.period,
        scope: b.scope,
        month: monthLabel,
        currentSpending,
        remainingAmount,
        percentageConsumed,
        thresholdStatus,
        createdAt: b.createdAt,
      };
    })
  );

  return {
    month: monthLabel,
    budgets: statuses,
  };
}

export async function deleteBudget(userId: string, budgetId: string) {
  if (!mongoose.Types.ObjectId.isValid(budgetId)) {
    throw new AppError(400, 'INVALID_ID', 'Invalid budget ID');
  }

  const deleted = await BudgetModel.findOneAndDelete({ _id: budgetId, userId });
  if (!deleted) {
    throw new AppError(404, 'BUDGET_NOT_FOUND', 'Budget not found');
  }

  return { deletedBudgetId: budgetId };
}

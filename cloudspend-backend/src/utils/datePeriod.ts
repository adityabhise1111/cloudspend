import { BillingRecordModel } from '../model/billingRecord.model';
import { AppError } from './apiResponse';

export interface ResolvedPeriod {
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  latestDatasetDate: Date | null;
}

export async function getLatestDatasetDate(userId: string): Promise<Date | null> {
  const latest = await BillingRecordModel.findOne({ userId })
    .sort({ usageDate: -1 })
    .select('usageDate')
    .lean();

  return latest ? new Date(latest.usageDate) : null;
}

export function getMonthRangeUtc(year: number, monthIndex0: number): { start: Date; end: Date } {
  const start = new Date(Date.UTC(year, monthIndex0, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthIndex0 + 1, 0, 23, 59, 59, 999));
  return { start, end };
}

export function parseMonthString(monthStr: string): { year: number; monthIndex0: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthStr.trim());
  if (!match) {
    throw new AppError(400, 'INVALID_MONTH', 'Month must be in YYYY-MM format');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new AppError(400, 'INVALID_MONTH', 'Month must be between 01 and 12');
  }
  return { year, monthIndex0: month - 1 };
}

function parseDateParam(value: string, isEnd: boolean): Date {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T${isEnd ? '23:59:59.999' : '00:00:00.000'}Z`);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(400, 'INVALID_DATE', `Invalid date parameter: ${value}`);
  }
  return parsed;
}

function isFullUtcMonth(from: Date, to: Date): boolean {
  const isFirstDay =
    from.getUTCDate() === 1 &&
    from.getUTCHours() === 0 &&
    from.getUTCMinutes() === 0 &&
    from.getUTCSeconds() === 0;

  if (!isFirstDay) return false;

  const expectedEnd = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0, 23, 59, 59, 999)
  );
  return (
    to.getUTCFullYear() === expectedEnd.getUTCFullYear() &&
    to.getUTCMonth() === expectedEnd.getUTCMonth() &&
    to.getUTCDate() === expectedEnd.getUTCDate()
  );
}

export async function resolveAnalysisPeriod(
  userId: string,
  fromParam?: string,
  toParam?: string
): Promise<ResolvedPeriod | null> {
  const latestDatasetDate = await getLatestDatasetDate(userId);

  if (!fromParam && !toParam) {
    if (!latestDatasetDate) {
      return null;
    }
    const year = latestDatasetDate.getUTCFullYear();
    const month = latestDatasetDate.getUTCMonth();
    const { start: from, end: to } = getMonthRangeUtc(year, month);
    const prevMonthDate = new Date(Date.UTC(year, month - 1, 1));
    const { start: previousFrom, end: previousTo } = getMonthRangeUtc(
      prevMonthDate.getUTCFullYear(),
      prevMonthDate.getUTCMonth()
    );

    return { from, to, previousFrom, previousTo, latestDatasetDate };
  }

  let from: Date;
  let to: Date;

  if (fromParam && toParam) {
    from = parseDateParam(fromParam, false);
    to = parseDateParam(toParam, true);
  } else if (fromParam) {
    from = parseDateParam(fromParam, false);
    to = latestDatasetDate && latestDatasetDate > from ? latestDatasetDate : new Date();
  } else {
    to = parseDateParam(toParam!, true);
    from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  }

  if (from > to) {
    throw new AppError(400, 'INVALID_DATE_RANGE', '"from" date must be before or equal to "to" date');
  }

  let previousFrom: Date;
  let previousTo: Date;

  if (isFullUtcMonth(from, to)) {
    const prevMonth = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - 1, 1));
    const prevRange = getMonthRangeUtc(prevMonth.getUTCFullYear(), prevMonth.getUTCMonth());
    previousFrom = prevRange.start;
    previousTo = prevRange.end;
  } else {
    const durationMs = to.getTime() - from.getTime() + 1;
    previousTo = new Date(from.getTime() - 1);
    previousFrom = new Date(previousTo.getTime() - durationMs + 1);
  }

  return { from, to, previousFrom, previousTo, latestDatasetDate };
}

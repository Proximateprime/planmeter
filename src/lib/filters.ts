import type { LimitWindow, PlanId, TaskType } from '../config/plans';
import { modelKey } from './model-key';
import type { UsageLog } from './types';

export type DateRangePreset = '7d' | '30d' | '90d' | 'all' | 'custom';

export interface LogFilters {
  plans: PlanId[]; // empty = all
  taskTypes: TaskType[]; // empty = all
  limitWindows: LimitWindow[]; // empty = all
  dateFrom: string | null; // YYYY-MM-DD, inclusive
  dateTo: string | null; // YYYY-MM-DD, inclusive
  models?: string[]; // empty/omitted = all; case-insensitive exact match on UsageLog.model
}

export const DEFAULT_FILTERS: LogFilters = {
  plans: [],
  taskTypes: [],
  limitWindows: [],
  dateFrom: null,
  dateTo: null,
  models: [],
};

/** The local calendar date (what the log form defaults to), as YYYY-MM-DD. */
function toLocalDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Resolves a date-range preset into concrete from/to bounds (YYYY-MM-DD), relative to `now`. */
export function resolveDateRangePreset(preset: DateRangePreset, now: Date): { from: string | null; to: string | null } {
  if (preset === 'all') return { from: null, to: null };
  if (preset === 'custom') return { from: null, to: null };
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  // "Last 7 days" = today and the 6 days before it, in the user's own time zone.
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  from.setDate(from.getDate() - (days - 1));
  // No end date: a session can be dated tomorrow (it's already tomorrow for someone further
  // east), and "the last 7 days" should still show it rather than hide it for a day.
  return { from: toLocalDateStr(from), to: null };
}

export function filterLogs(logs: UsageLog[], filters: LogFilters): UsageLog[] {
  return logs.filter((log) => {
    if (filters.plans.length > 0 && !filters.plans.includes(log.plan)) return false;
    if (filters.taskTypes.length > 0 && !filters.taskTypes.includes(log.task_type)) return false;
    if (filters.limitWindows.length > 0 && !filters.limitWindows.includes(log.limit_window)) return false;
    if (filters.dateFrom && log.work_date < filters.dateFrom) return false;
    if (filters.dateTo && log.work_date > filters.dateTo) return false;
    if (filters.models && filters.models.length > 0) {
      const logModel = modelKey(log.model ?? '');
      if (!filters.models.some((m) => modelKey(m) === logModel)) return false;
    }
    return true;
  });
}

/**
 * "My plans only": keeps logs on plans the person has logged themselves. Custom (Other)
 * plans match by their typed name, ignoring case and spaces at the ends.
 */
export function filterToMyPlans<T extends Pick<UsageLog, 'plan' | 'plan_other'>>(
  logs: T[],
  mine: { plan: PlanId; plan_other?: string | null }[],
): T[] {
  const name = (n: string | null | undefined) => (n ?? '').trim().toLowerCase();
  const myPlans = new Set(mine.filter((e) => e.plan !== 'other').map((e) => e.plan));
  const myOtherNames = new Set(mine.filter((e) => e.plan === 'other').map((e) => name(e.plan_other)));
  return logs.filter((l) => (l.plan === 'other' ? myOtherNames.has(name(l.plan_other)) : myPlans.has(l.plan)));
}

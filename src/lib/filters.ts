import type { LimitWindow, PlanId, TaskType } from '../config/plans';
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

function toDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Resolves a date-range preset into concrete from/to bounds (YYYY-MM-DD), relative to `now`. */
export function resolveDateRangePreset(preset: DateRangePreset, now: Date): { from: string | null; to: string | null } {
  if (preset === 'all') return { from: null, to: null };
  if (preset === 'custom') return { from: null, to: null };
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  from.setUTCDate(from.getUTCDate() - days);
  return { from: toDateStr(from), to: toDateStr(now) };
}

export function filterLogs(logs: UsageLog[], filters: LogFilters): UsageLog[] {
  return logs.filter((log) => {
    if (filters.plans.length > 0 && !filters.plans.includes(log.plan)) return false;
    if (filters.taskTypes.length > 0 && !filters.taskTypes.includes(log.task_type)) return false;
    if (filters.limitWindows.length > 0 && !filters.limitWindows.includes(log.limit_window)) return false;
    if (filters.dateFrom && log.work_date < filters.dateFrom) return false;
    if (filters.dateTo && log.work_date > filters.dateTo) return false;
    if (filters.models && filters.models.length > 0) {
      const logModel = (log.model ?? '').trim().toLowerCase();
      if (!filters.models.some((m) => m.trim().toLowerCase() === logModel)) return false;
    }
    return true;
  });
}

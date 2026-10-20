import type { LimitWindow, PlanId, TaskType } from '../config/plans';

/** Row shape as stored in / read from public.usage_logs. */
export interface UsageLog {
  id: string;
  created_at: string;
  plan: PlanId;
  plan_other: string | null;
  price_usd: number;
  task_type: TaskType;
  files_changed: number | null;
  agent_hours: number | null;
  prs: number | null;
  lines_changed: number | null;
  limit_window: LimitWindow;
  limit_pct: number;
  work_date: string; // YYYY-MM-DD
  note: string | null;
}

/** Fields the anon role is allowed to insert. */
export type UsageLogInsert = Omit<UsageLog, 'id' | 'created_at'>;

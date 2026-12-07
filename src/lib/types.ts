import type { BugType, EffortLevel, Harness, LimitWindow, Outcome, PlanId, TaskType } from '../config/plans';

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
  // Added in 0002_details.sql — all optional.
  model: string | null;
  effort: EffortLevel | null;
  harness: Harness | null;
  harness_other: string | null;
  parallel_sessions: number | null;
  hit_limit: boolean | null;
  time_to_limit_hours: number | null;
  retries_minutes: number | null;
  // Added in 0004_outcome_bug_type.sql — optional; older rows read as null/undefined.
  outcome?: Outcome | null;
  bug_type?: BugType | null;
}

/** Fields the anon role is allowed to insert. */
export type UsageLogInsert = Omit<UsageLog, 'id' | 'created_at'>;

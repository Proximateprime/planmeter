// Plan catalogue mirrors the `plan` check constraint in
// supabase/migrations/0001_usage_logs.sql. Prices are defaults only —
// the submit form lets the user override them, and the UI should always
// remind people to confirm their own billing page.

export type PlanId =
  | 'claude_pro'
  | 'claude_max_5x'
  | 'claude_max_20x'
  | 'cursor_pro'
  | 'cursor_pro_plus'
  | 'cursor_ultra'
  | 'chatgpt_plus'
  | 'chatgpt_pro'
  | 'grok_x_premium'
  | 'supergrok'
  | 'devin'
  | 'copilot_pro'
  | 'copilot_pro_plus'
  | 'other';

export interface PlanInfo {
  id: PlanId;
  label: string;
  /** Default monthly price in USD, or null when there is no sane default and the user must enter it. */
  defaultPriceUsd: number | null;
}

export const PLANS: PlanInfo[] = [
  { id: 'claude_pro', label: 'Claude Pro', defaultPriceUsd: 20 },
  { id: 'claude_max_5x', label: 'Claude Max 5x', defaultPriceUsd: 100 },
  { id: 'claude_max_20x', label: 'Claude Max 20x', defaultPriceUsd: 200 },
  { id: 'cursor_pro', label: 'Cursor Pro', defaultPriceUsd: 20 },
  { id: 'cursor_pro_plus', label: 'Cursor Pro+', defaultPriceUsd: 60 },
  { id: 'cursor_ultra', label: 'Cursor Ultra', defaultPriceUsd: 200 },
  { id: 'chatgpt_plus', label: 'ChatGPT Plus (Codex)', defaultPriceUsd: 20 },
  { id: 'chatgpt_pro', label: 'ChatGPT Pro (Codex)', defaultPriceUsd: 200 },
  { id: 'grok_x_premium', label: 'X Premium+ (Grok)', defaultPriceUsd: null },
  { id: 'supergrok', label: 'SuperGrok', defaultPriceUsd: 30 },
  { id: 'devin', label: 'Devin', defaultPriceUsd: null },
  { id: 'copilot_pro', label: 'GitHub Copilot Pro', defaultPriceUsd: 10 },
  { id: 'copilot_pro_plus', label: 'GitHub Copilot Pro+', defaultPriceUsd: 39 },
  { id: 'other', label: 'Other', defaultPriceUsd: null },
];

export const PLAN_IDS = PLANS.map((p) => p.id) as PlanId[];

export const PLAN_BY_ID: Record<PlanId, PlanInfo> = Object.fromEntries(
  PLANS.map((p) => [p.id, p]),
) as Record<PlanId, PlanInfo>;

export function planLabel(id: PlanId): string {
  return PLAN_BY_ID[id]?.label ?? id;
}

export type TaskType =
  | 'feature'
  | 'bugfix'
  | 'refactor'
  | 'tests'
  | 'greenfield'
  | 'docs'
  | 'devops'
  | 'data'
  | 'other';

export const TASK_TYPES: { id: TaskType; label: string }[] = [
  { id: 'feature', label: 'Feature' },
  { id: 'bugfix', label: 'Bugfix' },
  { id: 'refactor', label: 'Refactor' },
  { id: 'tests', label: 'Tests' },
  { id: 'greenfield', label: 'Greenfield' },
  { id: 'docs', label: 'Docs' },
  { id: 'devops', label: 'DevOps' },
  { id: 'data', label: 'Data' },
  { id: 'other', label: 'Other' },
];

export const TASK_TYPE_IDS = TASK_TYPES.map((t) => t.id) as TaskType[];

export type LimitWindow = '5h' | 'weekly' | 'monthly';

export const LIMIT_WINDOWS: { id: LimitWindow; label: string }[] = [
  { id: '5h', label: '5-hour window' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

export const LIMIT_WINDOW_IDS = LIMIT_WINDOWS.map((w) => w.id) as LimitWindow[];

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

const CLAUDE_TIP = 'Claude shows your usage at claude.ai under Settings, then Usage.';
const CODEX_TIP = 'ChatGPT shows Codex usage at chatgpt.com/codex/settings/usage, or type /status in Codex CLI.';

/**
 * Where each plan shows its usage meter, checked against the vendors' help pages on 2026-12-07.
 * Plans without a checked location have no tip rather than a guess.
 */
export const USAGE_METER_TIPS: Partial<Record<PlanId, string>> = {
  claude_pro: CLAUDE_TIP,
  claude_max_5x: CLAUDE_TIP,
  claude_max_20x: CLAUDE_TIP,
  chatgpt_plus: CODEX_TIP,
  chatgpt_pro: CODEX_TIP,
};

export const PLAN_IDS = PLANS.map((p) => p.id) as PlanId[];

// No prototype, so a pasted "constructor" or "toString" isn't mistaken for a plan.
export const PLAN_BY_ID: Record<PlanId, PlanInfo> = Object.assign(
  Object.create(null) as Record<PlanId, PlanInfo>,
  Object.fromEntries(PLANS.map((p) => [p.id, p])),
);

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

export type EffortLevel = 'low' | 'medium' | 'high' | 'max' | 'unknown';

export const EFFORT_LEVELS: { id: EffortLevel; label: string }[] = [
  { id: 'unknown', label: 'Not sure / default' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'max', label: 'Max' },
];

export const EFFORT_LEVEL_IDS = EFFORT_LEVELS.map((e) => e.id) as EffortLevel[];

export type Harness = 'claude_code' | 'codex_cli' | 'cursor' | 'devin' | 'other';

export const HARNESSES: { id: Harness; label: string }[] = [
  { id: 'claude_code', label: 'Claude Code' },
  { id: 'codex_cli', label: 'Codex CLI' },
  { id: 'cursor', label: 'Cursor' },
  { id: 'devin', label: 'Devin' },
  { id: 'other', label: 'Other' },
];

export const HARNESS_IDS = HARNESSES.map((h) => h.id) as Harness[];

/** Free-text suggestions for the model field — not an enum, just an autocomplete list. */
export const MODEL_SUGGESTIONS: string[] = [
  'Opus',
  'Sonnet',
  'Haiku',
  'GPT-5.1',
  'Codex',
  'Grok',
  'Composer',
  'SWE-1',
];

export type TimeToLimitUnit = 'hours' | 'days';

/** Did the session get the job done? Reported by the agent skill (0004_outcome_bug_type.sql). */
export type Outcome = 'done' | 'partial' | 'failed';

export const OUTCOMES: { id: Outcome; label: string }[] = [
  { id: 'done', label: 'Done' },
  { id: 'partial', label: 'Partly done' },
  { id: 'failed', label: "Couldn't do it" },
];

export const OUTCOME_IDS = OUTCOMES.map((o) => o.id) as Outcome[];

/** Kind of bug, for bugfix sessions. */
export type BugType =
  | 'ui'
  | 'logic'
  | 'crash'
  | 'performance'
  | 'build'
  | 'test'
  | 'data'
  | 'auth'
  | 'integration'
  | 'security'
  | 'other';

export const BUG_TYPES: { id: BugType; label: string }[] = [
  { id: 'ui', label: 'UI / layout' },
  { id: 'logic', label: 'Logic' },
  { id: 'crash', label: 'Crash / error' },
  { id: 'performance', label: 'Performance' },
  { id: 'build', label: 'Build / dependencies' },
  { id: 'test', label: 'Failing test' },
  { id: 'data', label: 'Data / database' },
  { id: 'auth', label: 'Sign-in / auth' },
  { id: 'integration', label: 'API / integration' },
  { id: 'security', label: 'Security' },
  { id: 'other', label: 'Other' },
];

export const BUG_TYPE_IDS = BUG_TYPES.map((b) => b.id) as BugType[];

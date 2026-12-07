import { BUG_TYPE_IDS, LIMIT_WINDOW_IDS, OUTCOME_IDS, PLAN_IDS, TASK_TYPE_IDS, planLabel, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
import type { MySession } from './personal-log';
import { median } from './stats';
import { monthlyEquivalentPct } from './normalize';
import { isRealDate } from './validate';
import type { UsageLogInsert } from './types';
import { modelKey } from './model-key';

/**
 * Your own usage, from the sessions saved in this browser. Works with no crowd data at
 * all: it answers "how many sessions like this fit in my window?" and "which kind of
 * work burns my limit fastest?" from your own logs.
 */

/** Fewer than this and a figure is shown as a rough guess. */
export const MIN_PERSONAL_SAMPLE = 3;

export interface UsageGroup {
  key: string;
  label: string;
  n: number;
  /** Median % of the window one session used. */
  medianPct: number | null;
  /** How many sessions like the median one fit in a full window (floor). */
  sessionsPerWindow: number | null;
  rough: boolean;
}

export interface PlanWindowSummary {
  plan: PlanId;
  planName: string;
  limitWindow: LimitWindow;
  overall: UsageGroup;
  byTask: UsageGroup[];
  byModel: UsageGroup[];
  /** Task type that uses the most per session, when at least two types are logged. */
  heaviestTask: { label: string; timesLightest: number | null } | null;
  /** Share of sessions with an outcome that got done (done / logged outcomes). */
  doneRate: number | null;
  nWithOutcome: number;
  /**
   * Median dollar cost of one session: the plan's monthly price times the share of a month's
   * limit the session used. Null when no session has a price above $0.
   */
  medianSessionCostUsd: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function group(key: string, label: string, entries: UsageLogInsert[]): UsageGroup {
  const pcts = entries.map((e) => Number(e.limit_pct)).filter((p) => Number.isFinite(p) && p > 0);
  const m = median(pcts);
  return {
    key,
    label,
    n: pcts.length,
    medianPct: m === null ? null : round2(m),
    sessionsPerWindow: m === null || m <= 0 ? null : Math.floor(100 / m),
    rough: pcts.length < MIN_PERSONAL_SAMPLE,
  };
}

function taskLabel(t: TaskType, labels: Record<string, string>): string {
  return labels[t] ?? t;
}

/** Groups your sessions by plan and window (a % of a 5-hour window and of a week aren't comparable). */
export function summarizeMyUsage(sessions: MySession[], taskLabels: Record<string, string> = {}): PlanWindowSummary[] {
  const byPlanWindow = new Map<string, UsageLogInsert[]>();
  for (const s of sessions) {
    const e = s.entry;
    if (!e || !e.plan || !e.limit_window) continue;
    // Custom ("other") plans are told apart by the name the user gave them.
    const planKey = e.plan === 'other' ? `other:${(e.plan_other ?? '').trim().toLowerCase()}` : e.plan;
    const key = `${planKey}|${e.limit_window}`;
    const list = byPlanWindow.get(key);
    if (list) list.push(e);
    else byPlanWindow.set(key, [e]);
  }

  const out: PlanWindowSummary[] = [];
  for (const entries of byPlanWindow.values()) {
    const first = entries[0];
    const planName = (first.plan === 'other' && first.plan_other?.trim()) || planLabel(first.plan);

    const tasks = new Map<TaskType, UsageLogInsert[]>();
    const models = new Map<string, { label: string; list: UsageLogInsert[] }>();
    for (const e of entries) {
      const t = tasks.get(e.task_type);
      if (t) t.push(e);
      else tasks.set(e.task_type, [e]);
      const model = (e.model ?? '').trim();
      if (model) {
        const k = modelKey(model);
        const m = models.get(k);
        if (m) m.list.push(e);
        else models.set(k, { label: model, list: [e] });
      }
    }

    const byTask = Array.from(tasks.entries())
      .map(([t, list]) => group(t, taskLabel(t, taskLabels), list))
      .sort((a, b) => (b.medianPct ?? -1) - (a.medianPct ?? -1));
    const byModel = Array.from(models.entries())
      .map(([k, { label, list }]) => group(k, label, list))
      .sort((a, b) => (a.medianPct ?? Infinity) - (b.medianPct ?? Infinity));

    let heaviestTask: PlanWindowSummary['heaviestTask'] = null;
    // Only task types with enough sessions, so one odd session doesn't become advice.
    const withPct = byTask.filter((g) => g.medianPct !== null && !g.rough);
    if (withPct.length >= 2) {
      const heavy = withPct[0];
      const light = withPct[withPct.length - 1];
      heaviestTask = {
        label: heavy.label,
        timesLightest: light.medianPct && heavy.medianPct ? round2(heavy.medianPct / light.medianPct) : null,
      };
    }

    const outcomes = entries.map((e) => e.outcome).filter((o): o is NonNullable<typeof o> => !!o);
    out.push({
      plan: first.plan,
      planName,
      limitWindow: first.limit_window,
      overall: group('all', 'All sessions', entries),
      byTask,
      byModel,
      heaviestTask,
      doneRate: outcomes.length > 0 ? round2(outcomes.filter((o) => o === 'done').length / outcomes.length) : null,
      nWithOutcome: outcomes.length,
      medianSessionCostUsd: (() => {
        const costs = entries
          .filter((e) => Number(e.price_usd) > 0 && Number(e.limit_pct) > 0)
          .map((e) => (Number(e.price_usd) * monthlyEquivalentPct(Number(e.limit_pct), e.limit_window)) / 100);
        const m = median(costs);
        // Not rounded to cents here: a few % of a 5-hour window on a $20 plan is under a cent.
        return m;
      })(),
    });
  }

  // Most-logged first.
  return out.sort((a, b) => b.overall.n - a.overall.n);
}

/** A JSON file of your sessions, to move them to another browser or hand to an agent. */
export const MY_SESSIONS_EXPORT_FORMAT = 'planmeter.my-sessions.v1';

export function exportMySessions(sessions: MySession[]): string {
  return JSON.stringify({ format: MY_SESSIONS_EXPORT_FORMAT, sessions }, null, 2);
}

export interface ImportResult {
  sessions: MySession[];
  skipped: number;
  /** Of the skipped: sessions already in this browser, and entries that couldn't be read. */
  duplicates: number;
  unreadable: number;
  error: string | null;
}

function optionalOneOf(v: unknown, allowed: readonly string[]): boolean {
  return v === undefined || v === null || (typeof v === 'string' && allowed.includes(v));
}

function optionalNumber(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
}

function looksLikeSession(s: unknown): s is MySession {
  if (!s || typeof s !== 'object') return false;
  const o = s as Record<string, unknown>;
  const e = o.entry as Record<string, unknown> | undefined;
  return (
    typeof o.id === 'string' &&
    typeof o.loggedAtMs === 'number' &&
    !!e &&
    (PLAN_IDS as string[]).includes(e.plan as string) &&
    (TASK_TYPE_IDS as string[]).includes(e.task_type as string) &&
    (LIMIT_WINDOW_IDS as string[]).includes(e.limit_window as string) &&
    o.loggedAtMs <= Date.now() + 86_400_000 &&
    typeof e.limit_pct === 'number' &&
    Number.isFinite(e.limit_pct) &&
    e.limit_pct > 0 &&
    e.limit_pct <= 100 &&
    typeof e.work_date === 'string' &&
    isRealDate(e.work_date) &&
    optionalOneOf(e.outcome, OUTCOME_IDS) &&
    optionalOneOf(e.bug_type, BUG_TYPE_IDS) &&
    ['price_usd', 'files_changed', 'lines_changed', 'agent_hours', 'prs', 'parallel_sessions', 'time_to_limit_hours', 'retries_minutes'].every((k) => optionalNumber(e[k])) &&
    optionalString(e.model) &&
    optionalString(e.plan_other)
  );
}

function optionalString(v: unknown): boolean {
  return v === undefined || v === null || typeof v === 'string';
}

/** Reads an export file. Sessions already in `existing` (same id) are skipped. */
export function parseMySessionsImport(text: string, existing: MySession[]): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { sessions: [], skipped: 0, duplicates: 0, unreadable: 0, error: "That file isn't a PlanMeter export. Load the .json file from Download my sessions; the spreadsheet (CSV) can't be loaded back." };
  }
  const obj = parsed as { format?: unknown; sessions?: unknown };
  if (!obj || obj.format !== MY_SESSIONS_EXPORT_FORMAT || !Array.isArray(obj.sessions)) {
    return { sessions: [], skipped: 0, duplicates: 0, unreadable: 0, error: "That file isn't a PlanMeter export. Load the .json file from Download my sessions; the spreadsheet (CSV) can't be loaded back." };
  }
  const have = new Set(existing.map((s) => s.id));
  const sessions: MySession[] = [];
  let duplicates = 0;
  let unreadable = 0;
  for (const s of obj.sessions) {
    if (!looksLikeSession(s)) {
      unreadable++;
      continue;
    }
    if (have.has(s.id)) {
      duplicates++;
      continue;
    }
    have.add(s.id);
    sessions.push(s);
  }
  return { sessions, skipped: duplicates + unreadable, duplicates, unreadable, error: null };
}

/** "$0.42", or "under $0.01" for a session that costs less than a cent of the monthly price. */
export function formatSessionCost(usd: number): string {
  return usd < 0.005 ? 'under $0.01' : `$${usd.toFixed(2)}`;
}

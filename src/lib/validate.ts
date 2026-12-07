import {
  BUG_TYPE_IDS,
  EFFORT_LEVEL_IDS,
  OUTCOME_IDS,
  HARNESS_IDS,
  LIMIT_WINDOW_IDS,
  PLAN_IDS,
  TASK_TYPE_IDS,
  type BugType,
  type EffortLevel,
  type Outcome,
  type Harness,
  type LimitWindow,
  type PlanId,
  type TaskType,
  type TimeToLimitUnit,
} from '../config/plans';
import { todayLocalDateString } from './local-date';
import { WINDOW_MAX_HOURS, timeToLimitHours } from './time-to-limit';
import type { UsageLogInsert } from './types';

/** Raw, string-based form state (what text inputs actually hold). */
export interface UsageLogDraft {
  plan: string;
  planOther: string;
  priceUsd: string;
  taskType: string;
  filesChanged: string;
  agentHours: string;
  prs: string;
  linesChanged: string;
  limitWindow: string;
  limitPct: string;
  workDate: string; // YYYY-MM-DD
  note: string;
  model: string;
  effort: string;
  harness: string;
  harnessOther: string;
  parallelSessions: string;
  limitOutcome: 'hit' | 'not_hit' | ''; // whether they hit the limit at all
  timeToLimitValue: string;
  timeToLimitUnit: TimeToLimitUnit;
  retriesMinutes: string;
  /** Optional: done / partial / failed. */
  outcome?: string;
  /** Optional: kind of bug, for bugfix sessions. */
  bugType?: string;
}

export type FieldErrors = Partial<Record<keyof UsageLogDraft, string>>;

export interface ValidationResult {
  valid: boolean;
  errors: FieldErrors;
  value: UsageLogInsert | null;
}

const MIN_WORK_DATE = '2024-01-01';
/** Matches the time_to_limit_hours check in supabase/migrations/0002_details.sql. */
const MAX_TIME_TO_LIMIT_HOURS = 2000;

/** True for a real calendar date written YYYY-MM-DD (rejects 2025-02-30 and 2025-13-01). */
export function isRealDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Tomorrow's date (UTC) as YYYY-MM-DD: the latest work_date the database accepts (UTC today + 1). */
export function maxAllowedWorkDate(now: Date): string {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  utc.setUTCDate(utc.getUTCDate() + 1);
  return utc.toISOString().slice(0, 10);
}

function parseOptionalNumber(raw: string): number | null | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return undefined;
  return n;
}

export function validateUsageLogDraft(draft: UsageLogDraft, now: Date = new Date()): ValidationResult {
  const errors: FieldErrors = {};

  // plan
  if (!PLAN_IDS.includes(draft.plan as PlanId)) {
    errors.plan = 'Choose a plan.';
  }
  const isOther = draft.plan === 'other';
  const planOtherTrimmed = draft.planOther.trim();
  if (isOther && planOtherTrimmed === '') {
    errors.planOther = 'Enter the plan name.';
  } else if (planOtherTrimmed.length > 60) {
    errors.planOther = 'Keep it under 60 characters.';
  }

  // price
  const price = Number(draft.priceUsd);
  if (draft.priceUsd.trim() === '' || !Number.isFinite(price)) {
    errors.priceUsd = 'Enter a price.';
  } else if (price < 0 || price > 2000) {
    errors.priceUsd = 'Price must be between $0 and $2000.';
  }

  // task type
  if (!TASK_TYPE_IDS.includes(draft.taskType as TaskType)) {
    errors.taskType = 'Choose a task type.';
  }

  // work measures
  const filesChanged = parseOptionalNumber(draft.filesChanged);
  if (filesChanged === undefined) {
    errors.filesChanged = 'Enter a whole number.';
  } else if (filesChanged !== null && (filesChanged < 0 || filesChanged > 5000 || !Number.isInteger(filesChanged))) {
    errors.filesChanged = 'Files changed must be a whole number from 0 to 5000.';
  }

  const agentHours = parseOptionalNumber(draft.agentHours);
  if (agentHours === undefined) {
    errors.agentHours = 'Enter a number.';
  } else if (agentHours !== null && (agentHours < 0 || agentHours > 168)) {
    errors.agentHours = 'Agent hours must be from 0 to 168.';
  }

  const prs = parseOptionalNumber(draft.prs);
  if (prs === undefined) {
    errors.prs = 'Enter a whole number.';
  } else if (prs !== null && (prs < 0 || prs > 200 || !Number.isInteger(prs))) {
    errors.prs = 'PRs must be a whole number from 0 to 200.';
  }

  const linesChanged = parseOptionalNumber(draft.linesChanged);
  if (linesChanged === undefined) {
    errors.linesChanged = 'Enter a whole number.';
  } else if (linesChanged !== null && (linesChanged < 0 || linesChanged > 500000 || !Number.isInteger(linesChanged))) {
    errors.linesChanged = 'Lines changed must be a whole number from 0 to 500000.';
  }

  const hasMeasure =
    (filesChanged ?? null) !== null ||
    (agentHours ?? null) !== null ||
    (prs ?? null) !== null ||
    (linesChanged ?? null) !== null;
  if (!hasMeasure && filesChanged !== undefined && agentHours !== undefined && prs !== undefined && linesChanged !== undefined) {
    errors.filesChanged = errors.filesChanged ?? 'Enter at least one work measure.';
  }

  // limit window
  if (!LIMIT_WINDOW_IDS.includes(draft.limitWindow as LimitWindow)) {
    errors.limitWindow = 'Choose a limit window.';
  }

  // limit pct
  const limitPct = Number(draft.limitPct);
  if (draft.limitPct.trim() === '' || !Number.isFinite(limitPct)) {
    errors.limitPct = 'Enter the % of your limit used.';
  } else if (limitPct <= 0 || limitPct > 100) {
    errors.limitPct = 'Must be greater than 0 and at most 100.';
  } else if (limitPct < 0.01) {
    // The database keeps two decimals, so anything smaller is saved as 0 and refused.
    errors.limitPct = 'The smallest amount you can log is 0.01%.';
  }

  // work date
  // Today in the person's own time zone. The database allows UTC tomorrow, which in the
  // evening in the Americas is two local days ahead, so that alone let future dates through.
  const localToday = todayLocalDateString(now);
  const dbMax = maxAllowedWorkDate(now);
  const maxDate = localToday < dbMax ? localToday : dbMax;
  if (draft.workDate.trim() === '') {
    errors.workDate = 'Choose a date.';
  } else if (!isRealDate(draft.workDate)) {
    errors.workDate = 'Use a real date, written YYYY-MM-DD.';
  } else if (draft.workDate < MIN_WORK_DATE) {
    errors.workDate = `Date must be on or after ${MIN_WORK_DATE}.`;
  } else if (draft.workDate > maxDate) {
    errors.workDate = "Date can't be in the future.";
  }

  // note
  if (draft.note.length > 500) {
    errors.note = 'Keep notes under 500 characters.';
  }

  // model (free text, optional, max 60)
  const modelTrimmed = draft.model.trim();
  if (modelTrimmed.length > 60) {
    errors.model = 'Keep it under 60 characters.';
  }

  // effort (optional)
  const effortTrimmed = draft.effort.trim();
  if (effortTrimmed !== '' && !EFFORT_LEVEL_IDS.includes(effortTrimmed as EffortLevel)) {
    errors.effort = 'Choose a valid effort level.';
  }

  // harness (optional)
  const harnessTrimmed = draft.harness.trim();
  if (harnessTrimmed !== '' && !HARNESS_IDS.includes(harnessTrimmed as Harness)) {
    errors.harness = 'Choose a valid tool.';
  }
  const harnessOtherTrimmed = draft.harnessOther.trim();
  if (harnessTrimmed === 'other' && harnessOtherTrimmed.length > 60) {
    errors.harnessOther = 'Keep it under 60 characters.';
  }

  // parallel sessions (optional, 1-20 integer)
  const parallelSessions = parseOptionalNumber(draft.parallelSessions);
  if (parallelSessions === undefined) {
    errors.parallelSessions = 'Enter a whole number.';
  } else if (
    parallelSessions !== null &&
    (parallelSessions < 1 || parallelSessions > 20 || !Number.isInteger(parallelSessions))
  ) {
    errors.parallelSessions = 'Parallel sessions must be a whole number from 1 to 20.';
  }

  // limit outcome + time to limit
  let hitLimit: boolean | null = null;
  let timeToLimitHoursValue: number | null = null;
  if (draft.limitOutcome === 'not_hit') {
    hitLimit = false;
  } else if (draft.limitOutcome === 'hit') {
    hitLimit = true;
    const amount = parseOptionalNumber(draft.timeToLimitValue);
    if (amount === undefined || amount === null) {
      errors.timeToLimitValue = 'Enter how long it took.';
    } else if (amount <= 0 || timeToLimitHours(amount, draft.timeToLimitUnit) > MAX_TIME_TO_LIMIT_HOURS) {
      errors.timeToLimitValue =
        draft.timeToLimitUnit === 'days' ? 'Enter more than 0 and at most 83.3 days.' : 'Enter more than 0 and at most 2000 hours.';
    } else if (
      LIMIT_WINDOW_IDS.includes(draft.limitWindow as LimitWindow) &&
      timeToLimitHours(amount, draft.timeToLimitUnit) > WINDOW_MAX_HOURS[draft.limitWindow as LimitWindow]
    ) {
      // A limit can't outlast its own window, so this is almost always the wrong window picked.
      errors.timeToLimitValue = {
        '5h': 'A 5-hour window runs out within 5 hours. Check the time, or pick the weekly or monthly window.',
        weekly: 'A weekly limit runs out within 7 days. Check the time, or pick the monthly window.',
        monthly: 'A monthly limit runs out within 31 days. Check the time.',
      }[draft.limitWindow as LimitWindow];
    } else {
      timeToLimitHoursValue = timeToLimitHours(amount, draft.timeToLimitUnit);
    }
  }

  // retries minutes (optional, 0-600)
  const retriesMinutes = parseOptionalNumber(draft.retriesMinutes);
  if (retriesMinutes === undefined) {
    errors.retriesMinutes = 'Enter a whole number of minutes.';
  } else if (retriesMinutes !== null && (retriesMinutes < 0 || retriesMinutes > 600 || !Number.isInteger(retriesMinutes))) {
    errors.retriesMinutes = 'Retry/fix-up minutes must be a whole number from 0 to 600.';
  }

  // outcome + bug type (optional; from the agent skill or the form)
  const outcomeTrimmed = (draft.outcome ?? '').trim();
  if (outcomeTrimmed !== '' && !OUTCOME_IDS.includes(outcomeTrimmed as Outcome)) {
    errors.outcome = 'Choose done, partial or failed.';
  }
  const bugTypeTrimmed = (draft.bugType ?? '').trim();
  if (bugTypeTrimmed !== '' && !BUG_TYPE_IDS.includes(bugTypeTrimmed as BugType)) {
    errors.bugType = 'Choose a listed bug type.';
  }

  const valid = Object.keys(errors).length === 0;
  if (!valid) {
    return { valid, errors, value: null };
  }

  const value: UsageLogInsert = {
    plan: draft.plan as PlanId,
    plan_other: isOther ? planOtherTrimmed : null,
    price_usd: price,
    task_type: draft.taskType as TaskType,
    files_changed: filesChanged ?? null,
    agent_hours: agentHours ?? null,
    prs: prs ?? null,
    lines_changed: linesChanged ?? null,
    limit_window: draft.limitWindow as LimitWindow,
    limit_pct: limitPct,
    work_date: draft.workDate,
    note: draft.note.trim() === '' ? null : draft.note,
    model: modelTrimmed === '' ? null : modelTrimmed,
    effort: effortTrimmed === '' ? null : (effortTrimmed as EffortLevel),
    harness: harnessTrimmed === '' ? null : (harnessTrimmed as Harness),
    // A name typed under Other is dropped if they then picked a listed tool.
    harness_other: harnessTrimmed === 'other' && harnessOtherTrimmed !== '' ? harnessOtherTrimmed : null,
    parallel_sessions: parallelSessions ?? null,
    hit_limit: hitLimit,
    time_to_limit_hours: timeToLimitHoursValue,
    retries_minutes: retriesMinutes ?? null,
    // Only sent when set, so a plain form entry still saves before 0004 is applied.
    ...(outcomeTrimmed !== '' ? { outcome: outcomeTrimmed as Outcome } : {}),
    // A bug type picked before switching away from Bugfix is dropped; the database refuses it.
    ...(bugTypeTrimmed !== '' && draft.taskType === 'bugfix' ? { bug_type: bugTypeTrimmed as BugType } : {}),
  };

  return { valid: true, errors: {}, value };
}

/** Honeypot field: if it has any value, the submission is treated as a bot. */
export function isHoneypotTriggered(honeypotValue: string): boolean {
  return honeypotValue.trim().length > 0;
}

/** Rejects submissions filled in suspiciously fast (bots skip reading the form). */
export function isSubmittedTooFast(formRenderedAtMs: number, submittedAtMs: number, minMs = 3000): boolean {
  return submittedAtMs - formRenderedAtMs < minMs;
}

/** Client-side throttle mirroring (a stricter subset of) the server's 5/hour limit. */
export function isLocalRateLimited(recentSubmissionTimestampsMs: number[], nowMs: number, maxPerHour = 5): boolean {
  const oneHourAgo = nowMs - 60 * 60 * 1000;
  const recentCount = recentSubmissionTimestampsMs.filter((t) => t > oneHourAgo).length;
  return recentCount >= maxPerHour;
}

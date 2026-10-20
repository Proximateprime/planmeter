import { LIMIT_WINDOW_IDS, PLAN_IDS, TASK_TYPE_IDS, type LimitWindow, type PlanId, type TaskType } from '../config/plans';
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
}

export type FieldErrors = Partial<Record<keyof UsageLogDraft, string>>;

export interface ValidationResult {
  valid: boolean;
  errors: FieldErrors;
  value: UsageLogInsert | null;
}

const MIN_WORK_DATE = '2024-01-01';

/** Today's date (UTC) as YYYY-MM-DD, the max allowed work_date per the DB check (today + 1). */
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
  }

  // work date
  const maxDate = maxAllowedWorkDate(now);
  if (draft.workDate.trim() === '') {
    errors.workDate = 'Choose a date.';
  } else if (draft.workDate < MIN_WORK_DATE) {
    errors.workDate = `Date must be on or after ${MIN_WORK_DATE}.`;
  } else if (draft.workDate > maxDate) {
    errors.workDate = "Date can't be in the future.";
  }

  // note
  if (draft.note.length > 500) {
    errors.note = 'Keep notes under 500 characters.';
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

import { getSupabaseClient } from './supabase';
import type { UsageLog, UsageLogInsert } from './types';

export const MAX_FETCH_ROWS = 5000;
/**
 * Supabase returns at most 1,000 rows per request by default, whatever .limit() asks
 * for, so a plain .limit(5000) silently stops at 1,000. Fetch in pages instead.
 */
export const FETCH_PAGE_SIZE = 1000;

export async function fetchUsageLogs(): Promise<UsageLog[]> {
  const supabase = getSupabaseClient();
  const rows: UsageLog[] = [];
  while (rows.length < MAX_FETCH_ROWS) {
    const from = rows.length;
    const to = Math.min(from + FETCH_PAGE_SIZE, MAX_FETCH_ROWS) - 1;
    const { data, error } = await supabase
      .from('usage_logs')
      .select('*')
      .order('created_at', { ascending: false })
      // A second sort key keeps pages from overlapping when two rows share a time.
      .order('id', { ascending: false })
      .range(from, to);

    if (error) throw new Error(error.message);
    const page = (data ?? []) as UsageLog[];
    rows.push(...page);
    // A short page means there is nothing more.
    if (page.length === 0 || page.length < to - from + 1) break;
  }
  return rows;
}

export const RATE_LIMITED_PREFIX = 'rate_limited:';

export function isRateLimitedMessage(message: string): boolean {
  return message.startsWith(RATE_LIMITED_PREFIX) || message.includes(RATE_LIMITED_PREFIX);
}

/** Friendly copy shown for any rate_limited: error from the DB trigger. */
export const RATE_LIMITED_FRIENDLY_MESSAGE =
  "You've hit the submission limit for now (max 5 per hour, 20 per day) — thanks for logging so much! Please try again later.";

export interface SubmitResult {
  ok: boolean;
  rateLimited: boolean;
  errorMessage: string | null;
  id: string | null;
}

/** True when the database doesn't have the newer outcome / bug_type columns yet (migration 0004). */
export function isMissingOptionalColumn(message: string): boolean {
  return /'(outcome|bug_type)' column|column "?(outcome|bug_type)"? .*does not exist/i.test(message);
}

/** Turns a raw database or network error from saving into a sentence a person can act on. */
export function friendlySaveError(raw: string): string {
  const msg = raw.trim();
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return "Couldn't reach PlanMeter's database. Check your connection and press Save again.";
  }
  if (/time_to_limit_within_window/i.test(msg)) {
    return 'The time until the limit ran out is longer than the limit window itself. Check the time, or pick the right window.';
  }
  if (/time_to_limit_needs_hit/i.test(msg)) {
    return 'A time until the limit ran out only fits a session that hit the limit. Pick "I hit the limit after…" or clear the time.';
  }
  if (/violates check constraint/i.test(msg)) {
    return 'One of the numbers is outside what PlanMeter accepts. Check the ranges under each field and try again.';
  }
  if (/row-level security|permission denied/i.test(msg)) {
    return "PlanMeter isn't accepting new sessions right now. Try again later.";
  }
  return `Couldn't save your session: ${msg || 'unknown error'}`;
}

export async function insertUsageLog(row: UsageLogInsert): Promise<SubmitResult> {
  const supabase = getSupabaseClient();
  let { data, error } = await supabase.from('usage_logs').insert(row).select('id').single();

  // If the database hasn't had migration 0004 yet, save the entry without the two
  // optional fields rather than refusing it outright.
  if (error && isMissingOptionalColumn(error.message) && ('outcome' in row || 'bug_type' in row)) {
    const { outcome: _outcome, bug_type: _bugType, ...rest } = row;
    ({ data, error } = await supabase.from('usage_logs').insert(rest).select('id').single());
  }

  if (!error) {
    return { ok: true, rateLimited: false, errorMessage: null, id: (data as { id: string } | null)?.id ?? null };
  }

  if (isRateLimitedMessage(error.message)) {
    return { ok: false, rateLimited: true, errorMessage: RATE_LIMITED_FRIENDLY_MESSAGE, id: null };
  }

  return { ok: false, rateLimited: false, errorMessage: friendlySaveError(error.message), id: null };
}

export interface FeedbackInsert {
  app: 'planmeter';
  message: string;
  email: string | null;
  name: string | null;
  page: string | null;
}

export async function insertFeedback(row: FeedbackInsert): Promise<SubmitResult> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from('app_feedback').insert(row);

  if (!error) return { ok: true, rateLimited: false, errorMessage: null, id: null };
  if (isRateLimitedMessage(error.message)) {
    return { ok: false, rateLimited: true, errorMessage: RATE_LIMITED_FRIENDLY_MESSAGE, id: null };
  }
  return { ok: false, rateLimited: false, errorMessage: error.message, id: null };
}

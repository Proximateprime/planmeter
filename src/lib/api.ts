import { getSupabaseClient } from './supabase';
import type { UsageLog, UsageLogInsert } from './types';

export const MAX_FETCH_ROWS = 5000;

export async function fetchUsageLogs(): Promise<UsageLog[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('usage_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(MAX_FETCH_ROWS);

  if (error) throw new Error(error.message);
  return (data ?? []) as UsageLog[];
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

export async function insertUsageLog(row: UsageLogInsert): Promise<SubmitResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from('usage_logs').insert(row).select('id').single();

  if (!error) {
    return { ok: true, rateLimited: false, errorMessage: null, id: (data as { id: string } | null)?.id ?? null };
  }

  if (isRateLimitedMessage(error.message)) {
    return { ok: false, rateLimited: true, errorMessage: RATE_LIMITED_FRIENDLY_MESSAGE, id: null };
  }

  return { ok: false, rateLimited: false, errorMessage: error.message, id: null };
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

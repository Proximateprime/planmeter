-- Additive, idempotent: new optional detail columns on public.usage_logs
-- (model, effort, harness, parallel sessions, time-to-limit, retries).
-- Keeps the RLS / insert-grant / rate-limit pattern from 0001_usage_logs.sql.
-- Safe to run twice.

alter table public.usage_logs add column if not exists model text
  check (model is null or char_length(model) <= 60);

alter table public.usage_logs add column if not exists effort text
  check (effort is null or effort in ('low','medium','high','max','unknown'));

alter table public.usage_logs add column if not exists harness text
  check (harness is null or harness in ('claude_code','codex_cli','cursor','devin','other'));

alter table public.usage_logs add column if not exists harness_other text
  check (harness_other is null or char_length(harness_other) <= 60);

alter table public.usage_logs add column if not exists parallel_sessions integer
  check (parallel_sessions is null or (parallel_sessions >= 1 and parallel_sessions <= 20));

alter table public.usage_logs add column if not exists hit_limit boolean;

alter table public.usage_logs add column if not exists time_to_limit_hours numeric(8,2)
  check (time_to_limit_hours is null or (time_to_limit_hours >= 0 and time_to_limit_hours <= 2000));

alter table public.usage_logs add column if not exists retries_minutes integer
  check (retries_minutes is null or (retries_minutes >= 0 and retries_minutes <= 600));

-- Re-grant insert including the new columns. Postgres column-privilege grants
-- accumulate, so this is additive and safe alongside the 0001 grant.
grant insert (model, effort, harness, harness_other, parallel_sessions, hit_limit, time_to_limit_hours, retries_minutes)
  on public.usage_logs to anon, authenticated;

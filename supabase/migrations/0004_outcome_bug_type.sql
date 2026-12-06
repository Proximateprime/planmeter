-- Additive, idempotent: outcome and bug type for agent-reported sessions
-- (the PlanMeter agent skill). Lets the dashboard build "which model for which
-- task" profiles. Same RLS / insert-grant / rate-limit pattern as 0001 and 0002.
-- Safe to run twice. Run this before deploying the site build that sends these fields.

alter table public.usage_logs add column if not exists outcome text
  check (outcome is null or outcome in ('done','partial','failed'));

alter table public.usage_logs add column if not exists bug_type text
  check (bug_type is null or bug_type in
    ('ui','logic','crash','performance','build','test','data','auth','integration','security','other'));

grant insert (outcome, bug_type) on public.usage_logs to anon, authenticated;

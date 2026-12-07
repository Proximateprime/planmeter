-- Additive, idempotent: the database refuses the same impossible entries the form
-- already refuses, so a request sent straight to the API can't add them either.
--   * a limit can't run out after its own window ends (5 h, 7 days, 31 days)
--   * a time to the limit only makes sense when the limit was hit
--   * a bug type only makes sense on a bugfix session
-- Safe to run twice.

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'usage_logs_time_to_limit_within_window'
                 and conrelid = 'public.usage_logs'::regclass) then
    alter table public.usage_logs add constraint usage_logs_time_to_limit_within_window
      check (time_to_limit_hours is null or time_to_limit_hours <=
        case limit_window when '5h' then 5 when 'weekly' then 168 else 744 end);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'usage_logs_time_to_limit_needs_hit'
                 and conrelid = 'public.usage_logs'::regclass) then
    alter table public.usage_logs add constraint usage_logs_time_to_limit_needs_hit
      check (time_to_limit_hours is null or hit_limit is true);
  end if;

  if not exists (select 1 from pg_constraint where conname = 'usage_logs_bug_type_only_bugfix'
                 and conrelid = 'public.usage_logs'::regclass) then
    alter table public.usage_logs add constraint usage_logs_bug_type_only_bugfix
      check (bug_type is null or task_type = 'bugfix');
  end if;
end $$;

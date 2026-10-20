-- App B: AI coding plan usage log. Public anonymous submissions, public read.
create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  plan text not null check (plan in (
    'claude_pro','claude_max_5x','claude_max_20x',
    'cursor_pro','cursor_pro_plus','cursor_ultra',
    'chatgpt_plus','chatgpt_pro',
    'grok_x_premium','supergrok','devin',
    'copilot_pro','copilot_pro_plus','other')),
  plan_other text check (plan_other is null or char_length(plan_other) <= 60),
  price_usd numeric(7,2) not null check (price_usd >= 0 and price_usd <= 2000),
  task_type text not null check (task_type in (
    'feature','bugfix','refactor','tests','greenfield','docs','devops','data','other')),
  files_changed integer check (files_changed is null or (files_changed >= 0 and files_changed <= 5000)),
  agent_hours numeric(6,2) check (agent_hours is null or (agent_hours >= 0 and agent_hours <= 168)),
  prs integer check (prs is null or (prs >= 0 and prs <= 200)),
  lines_changed integer check (lines_changed is null or (lines_changed >= 0 and lines_changed <= 500000)),
  limit_window text not null check (limit_window in ('5h','weekly','monthly')),
  limit_pct numeric(5,2) not null check (limit_pct > 0 and limit_pct <= 100),
  work_date date not null check (work_date >= date '2024-01-01' and work_date <= (now() at time zone 'utc')::date + 1),
  note text check (note is null or char_length(note) <= 500),
  constraint some_work_measure check (files_changed is not null or agent_hours is not null or prs is not null or lines_changed is not null)
);
create index if not exists usage_logs_plan_date_idx on public.usage_logs (plan, work_date desc);

-- Private rate-limit ledger (not exposed to anon).
create table if not exists public.usage_logs_rate (
  id bigserial primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_logs_rate_ip_idx on public.usage_logs_rate (ip_hash, created_at desc);
alter table public.usage_logs_rate enable row level security;
revoke all on public.usage_logs_rate from anon, authenticated;

create or replace function public.usage_logs_rate_limit()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  hdrs json;
  ip text;
  h text;
  n int;
begin
  begin
    hdrs := current_setting('request.headers', true)::json;
  exception when others then hdrs := null;
  end;
  ip := coalesce(split_part(hdrs->>'x-forwarded-for', ',', 1), hdrs->>'cf-connecting-ip', 'unknown');
  h := encode(extensions.digest(ip || ':usage-log-salt', 'sha256'), 'hex');
  select count(*) into n from public.usage_logs_rate where ip_hash = h and created_at > now() - interval '1 hour';
  if n >= 5 then
    raise exception 'rate_limited: too many submissions, try again later' using errcode = 'P0001';
  end if;
  select count(*) into n from public.usage_logs_rate where ip_hash = h and created_at > now() - interval '1 day';
  if n >= 20 then
    raise exception 'rate_limited: daily limit reached' using errcode = 'P0001';
  end if;
  insert into public.usage_logs_rate (ip_hash) values (h);
  delete from public.usage_logs_rate where created_at < now() - interval '2 days';
  new.id := gen_random_uuid();
  new.created_at := now();
  return new;
end $$;
revoke all on function public.usage_logs_rate_limit() from public, anon, authenticated;

drop trigger if exists usage_logs_rate_limit_trg on public.usage_logs;
create trigger usage_logs_rate_limit_trg before insert on public.usage_logs
  for each row execute function public.usage_logs_rate_limit();

alter table public.usage_logs enable row level security;
revoke all on public.usage_logs from anon, authenticated;
grant select on public.usage_logs to anon, authenticated;
grant insert (plan, plan_other, price_usd, task_type, files_changed, agent_hours, prs, lines_changed, limit_window, limit_pct, work_date, note)
  on public.usage_logs to anon, authenticated;

drop policy if exists "anon can read usage logs" on public.usage_logs;
create policy "anon can read usage logs" on public.usage_logs for select to anon, authenticated using (true);
drop policy if exists "anon can insert usage logs" on public.usage_logs;
create policy "anon can insert usage logs" on public.usage_logs for insert to anon, authenticated with check (true);

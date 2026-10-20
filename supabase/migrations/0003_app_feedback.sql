-- Shared feedback inbox, used identically across quotedrop / planmeter / agentconfig.
-- Idempotent and safe to apply more than once (e.g. if another app's copy of this
-- same file already ran against this project).
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  app text not null check (app in ('quotedrop','planmeter','agentconfig')),
  message text not null check (char_length(message) between 1 and 2000),
  email text check (email is null or char_length(email) <= 254),
  name text check (name is null or char_length(name) <= 100),
  page text check (page is null or char_length(page) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_app_created_idx on public.app_feedback (app, created_at desc);

alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant insert (app, message, email, name, page) on public.app_feedback to anon, authenticated;

drop policy if exists "anon can insert feedback" on public.app_feedback;
create policy "anon can insert feedback" on public.app_feedback for insert to anon, authenticated with check (true);
-- No select/update/delete policies for anon/authenticated: insert-only inbox.

-- Private rate-limit ledger, same salted-IP-hash pattern as usage_logs_rate.
create table if not exists public.app_feedback_rate (
  id bigserial primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_rate_ip_idx on public.app_feedback_rate (ip_hash, created_at desc);
alter table public.app_feedback_rate enable row level security;
revoke all on public.app_feedback_rate from anon, authenticated;

create or replace function public.app_feedback_rate_limit()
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
  h := encode(extensions.digest(ip || ':app-feedback-salt', 'sha256'), 'hex');
  select count(*) into n from public.app_feedback_rate where ip_hash = h and created_at > now() - interval '1 minute';
  if n >= 5 then
    raise exception 'rate_limited: too many submissions, try again later' using errcode = 'P0001';
  end if;
  insert into public.app_feedback_rate (ip_hash) values (h);
  delete from public.app_feedback_rate where created_at < now() - interval '2 days';
  new.id := gen_random_uuid();
  new.created_at := now();
  return new;
end $$;
revoke all on function public.app_feedback_rate_limit() from public, anon, authenticated;

drop trigger if exists app_feedback_rate_limit_trg on public.app_feedback;
create trigger app_feedback_rate_limit_trg before insert on public.app_feedback
  for each row execute function public.app_feedback_rate_limit();

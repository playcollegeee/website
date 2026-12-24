-- 0041：追蹤名單＋報名表步驟統計（2026-12-24 使用者要求）
--   1. activity_followups：老師追蹤「還沒付款」「上過活動」的進度（聯絡幾次、下次哪天提醒、不用追）
--   2. signup_steps：報名表匿名統計，只記填到第幾步、漏填哪一欄；不存姓名、電話、Email、IP 或任何填寫內容
--   3. log_signup_step／signup_step_stats／signup_missing_stats：寫入與統計，只給伺服器（service role）呼叫
begin;

create table if not exists activity_followups (
  booking_id uuid not null references activity_bookings (id) on delete cascade,
  kind text not null check (kind in ('pay', 'after')), -- pay＝還沒付款；after＝上過活動，邀請下一步
  state text not null default 'open' check (state in ('open', 'closed')), -- closed＝不用追
  contact_count int not null default 0 check (contact_count >= 0),
  contacted_at timestamptz,
  next_on date, -- 下次提醒日（台灣日期）
  note text check (note is null or length(note) <= 300),
  updated_by uuid references teachers (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (booking_id, kind)
);
alter table activity_followups enable row level security;

create table if not exists signup_steps (
  id uuid primary key, -- 每次打開報名頁隨機產生，只留在那一頁的記憶體，不寫 Cookie、不能跨頁辨識
  run_id uuid not null references activity_runs (id) on delete cascade,
  step smallint not null check (step between 1 and 8), -- 走到最遠的一步，對照 src/lib/signupSteps.ts
  missing text[] not null default '{}', -- 按送出時漏填過的欄位代號
  source text not null default 'other' check (source in ('ad', 'social', 'search', 'other')),
  device text not null default 'desktop' check (device in ('mobile', 'desktop')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists signup_steps_created_idx on signup_steps (created_at);
create index if not exists signup_steps_run_idx on signup_steps (run_id, created_at);
alter table signup_steps enable row level security;

-- 同一次打開只留一筆：步驟只會往前，漏填欄位累加；順便清掉 180 天以前的紀錄
create or replace function log_signup_step(p_id uuid, p_run uuid, p_step int, p_missing text[], p_source text, p_device text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from activity_runs where id = p_run and status = 'open') then return; end if;
  insert into signup_steps as s (id, run_id, step, missing, source, device)
  values (p_id, p_run, p_step, coalesce(p_missing, '{}'), p_source, p_device)
  on conflict (id) do update
    set step = greatest(s.step, excluded.step),
        missing = (select coalesce(array_agg(distinct x), '{}') from unnest(s.missing || excluded.missing) x),
        updated_at = now()
    where s.run_id = excluded.run_id;
  if random() < 0.02 then
    delete from signup_steps where created_at < now() - interval '180 days';
  end if;
end;
$$;

create or replace function signup_step_stats(p_since timestamptz)
returns table (run_id uuid, source text, device text, step smallint, n bigint)
language sql stable security definer set search_path = public as $$
  select s.run_id, s.source, s.device, s.step, count(*) from signup_steps s where s.created_at >= p_since group by 1, 2, 3, 4;
$$;

create or replace function signup_missing_stats(p_since timestamptz)
returns table (run_id uuid, field text, n bigint)
language sql stable security definer set search_path = public as $$
  select s.run_id, f, count(*) from signup_steps s cross join lateral unnest(s.missing) f where s.created_at >= p_since group by 1, 2;
$$;

revoke all on function log_signup_step(uuid, uuid, int, text[], text, text) from public, anon, authenticated;
revoke all on function signup_step_stats(timestamptz) from public, anon, authenticated;
revoke all on function signup_missing_stats(timestamptz) from public, anon, authenticated;
grant execute on function log_signup_step(uuid, uuid, int, text[], text, text) to service_role;
grant execute on function signup_step_stats(timestamptz) to service_role;
grant execute on function signup_missing_stats(timestamptz) to service_role;

commit;

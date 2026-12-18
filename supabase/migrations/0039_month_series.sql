-- 0039：月份主題自動帶入活動報名；積木故事屋、樂高動滋動的主題分開（2026-12-18 使用者決定）
--   plan_series            月份主題裡每個系列一筆：積木故事屋 story／樂高動滋動 move
--                          各自的主題名稱、說明，以及連到「活動報名」的開課 run_id
--   plan_items.slot_id     規劃裡的一場 ↔ 活動報名的一個場次（「更新場次」用來比對）
-- 既有資料：月份規劃原本的主題放到積木故事屋；1 月積木故事屋已手動開好的報名，
--           依「場次日期落在該月」自動連回規劃，報名裡有、規劃沒有的場次補進規劃。
-- 在 Supabase → SQL Editor 貼上整份執行（只需執行一次）。

begin;

create table if not exists plan_series (
  plan_id uuid not null references plans (id) on delete cascade,
  section text not null check (section in ('story', 'move')),
  theme text check (theme is null or length(theme) <= 80),            -- 這個系列這個月的主題
  summary text check (summary is null or length(summary) <= 3000),    -- 主題說明（建立報名時帶入開課簡介）
  run_id uuid references activity_runs (id) on delete set null,       -- 活動報名的開課
  updated_by uuid references teachers (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (plan_id, section)
);
-- 一個開課只對應一份月份規劃的一個系列
create unique index if not exists plan_series_run on plan_series (run_id) where run_id is not null;
alter table plan_series enable row level security;

alter table plan_items add column if not exists slot_id uuid references activity_slots (id) on delete set null;
create unique index if not exists plan_items_slot on plan_items (slot_id) where slot_id is not null;

-- ---------- 既有資料 ----------
-- 1) 月份規劃原本的主題放到積木故事屋（目前只有 1 月一份，主題是故事屋的報名）；樂高動滋動先空著
insert into plan_series (plan_id, section, theme)
select p.id, s.section, case when s.section = 'story' then p.theme end
  from plans p cross join (values ('story'), ('move')) as s(section)
 where p.kind = 'month'
on conflict do nothing;
-- 規劃清單上的主題改成「故事屋：…」（之後由後台存主題時自動組成，見 src/lib/plans.ts 的 monthThemeText）
update plans set theme = left('故事屋：' || theme, 80) where kind = 'month' and theme is not null and theme not like '故事屋：%';

-- 2) 已經開好的積木故事屋／樂高動滋動報名，連回同一個月的規劃（同一系列同一個月剛好一個開課才連）
do $$
declare
  r record;
  sl record;
  item uuid;
begin
  for r in
    with runs as (
      select ps.plan_id, ps.section, ar.id as run_id
        from plan_series ps
        join plans p on p.id = ps.plan_id
        join activities a on regexp_replace(a.title, '\s', '', 'g') = case ps.section when 'story' then '積木故事屋' else '樂高動滋動' end
        join activity_themes t on t.activity_id = a.id
        join activity_runs ar on ar.theme_id = t.id
       where ps.run_id is null
         and not exists (select 1 from plan_series x where x.run_id = ar.id)
         and exists (
           select 1 from activity_slots s
            where s.run_id = ar.id
              and to_char(s.first_start at time zone 'Asia/Taipei', 'YYYY-MM') = to_char(p.start_date, 'YYYY-MM')
         )
       group by ps.plan_id, ps.section, ar.id
    )
    select plan_id, section, (array_agg(run_id))[1] as run_id from runs group by plan_id, section having count(*) = 1
  loop
    update plan_series set run_id = r.run_id, updated_at = now() where plan_id = r.plan_id and section = r.section;
    for sl in select * from activity_slots where run_id = r.run_id and first_start is not null order by first_start loop
      -- 同一天、還沒連到場次的那一場就連起來；沒有就補一場
      select id into item from plan_items
       where plan_id = r.plan_id and section = r.section and slot_id is null
         and day = (sl.first_start at time zone 'Asia/Taipei')::date
       order by created_at limit 1;
      if item is null then
        insert into plan_items (plan_id, section, day, title, slot_id)
        values (r.plan_id, r.section, (sl.first_start at time zone 'Asia/Taipei')::date, sl.label, sl.id);
      else
        update plan_items set slot_id = sl.id where id = item;
      end if;
    end loop;
  end loop;
end $$;

commit;

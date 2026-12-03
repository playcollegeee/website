-- 0031：縮網址（2026-12-03 使用者要求：所有活動、冬夏令營梯次的報名網址都用縮網址，後台產生 QR 碼做海報）
-- 網址格式：https://playcollegeee.com/s/代碼（4 碼小寫英數，去掉容易看錯的 0 o 1 i l）
-- 每一次開課（activity_runs，冬夏令營梯次也是一次開課）新增時自動產生一個代碼；舊的開課在這裡補上
-- 轉址時才決定要去哪裡：冬夏令營梯次 → /camp/signup/營隊id，其他 → /signup/開課id

create table if not exists short_links (
  code text primary key check (code ~ '^[a-z0-9-]{3,40}$'),
  run_id uuid unique references activity_runs (id) on delete cascade, -- 對應的開課
  target text check (target is null or target ~ '^/[^/]'),             -- 不是開課的連結才用（站內路徑）
  clicks int not null default 0,                                        -- 被點或掃了幾次
  last_click_at timestamptz,
  created_at timestamptz not null default now(),
  check (run_id is not null or target is not null)
);

-- 只有伺服器（service key）讀寫
alter table short_links enable row level security;

-- 產生一個沒用過的代碼
create or replace function new_short_code() returns text
language plpgsql as $$
declare
  chars constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  c text;
  len int := 4;
  tries int := 0;
begin
  loop
    c := '';
    for i in 1..len loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from short_links where code = c);
    tries := tries + 1;
    if tries % 20 = 0 then len := len + 1; end if; -- 4 碼快用完時自動變長
  end loop;
  return c;
end $$;

-- 新增開課時自動建立縮網址
create or replace function activity_runs_short_link() returns trigger
language plpgsql as $$
begin
  insert into short_links (code, run_id) values (new_short_code(), new.id) on conflict (run_id) do nothing;
  return new;
end $$;

drop trigger if exists activity_runs_short_link on activity_runs;
create trigger activity_runs_short_link after insert on activity_runs
for each row execute function activity_runs_short_link();

-- 補上已經有的開課
do $$
declare r record;
begin
  for r in select id from activity_runs where id not in (select run_id from short_links where run_id is not null) order by created_at loop
    insert into short_links (code, run_id) values (new_short_code(), r.id);
  end loop;
end $$;

-- 記一次點擊（轉址時呼叫）
create or replace function short_link_hit(p_code text) returns void
language sql as $$
  update short_links set clicks = clicks + 1, last_click_at = now() where code = p_code;
$$;

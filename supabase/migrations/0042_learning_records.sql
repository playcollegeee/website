-- 0042：孩子的學習歷程＋補登舊紀錄（2026-12-25 使用者要求「我要知道學生以前上過那些課程」）
--   learning_records：系統上線前（舊 Google 表單、紙本）或沒有走官網報名的課，由老師補登到活動名單的某個人
--   官網報名（含冬夏令營）已收款的紀錄直接從 activity_bookings 算，不另外存
begin;

create table if not exists learning_records (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references contact_people (id) on delete cascade, -- 刪除家庭名單時一起刪
  taken_on date not null,                                                   -- 上課日期（多天的課填第一天）
  title text not null check (length(title) between 1 and 80),               -- 課程或活動名稱
  category text check (category is null or length(category) <= 40),        -- 系列（例：樂高、3D 列印、美學、冬令營）
  lessons int check (lessons is null or lessons between 1 and 200),         -- 堂數（選填）
  note text check (note is null or length(note) <= 300),
  source text not null default 'manual' check (source in ('manual', 'import')), -- 手動補登／整批匯入
  created_by uuid references teachers (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (person_id, taken_on, title)                                       -- 同一份舊資料重複匯入不會變兩筆
);
create index if not exists learning_records_person on learning_records (person_id, taken_on);
alter table learning_records enable row level security;
-- 只給伺服器（service role）讀寫，沒有開放給瀏覽器的 policy

commit;

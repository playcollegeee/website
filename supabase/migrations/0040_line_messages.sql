-- 玩學院整合系統：官方 LINE 家長訊息與 AI 回覆草稿（2026-12-23，「串接 LINE 起草家長回覆」對話）
--   家長傳訊息到官方 LINE → Webhook（/api/line/webhook）存進這裡 → AI 依常見問題擬回覆草稿
--   → 管理員與行政收到手機通知 → 在後台「LINE 家長訊息」確認、修改後才送出（絕不自動發送）
--   1. line_contacts：LINE 好友（只存 LINE 使用者 ID 與暱稱，不存電話、照片）
--   2. line_messages：收到與送出的訊息（只存文字；貼圖、圖片只記種類）
--   3. line_drafts：AI 草稿與處理狀態
--   個資最小保存：訊息與草稿保存 90 天，Webhook 每天自動刪除過期資料（purge_line_data）
--   全部開 RLS 且不開放任何政策：只有後台伺服器（service role）能讀寫
-- 在 Supabase → SQL Editor 貼上整份執行（只需執行一次）。不會刪除既有資料。

begin;

create table if not exists line_contacts (
  id uuid primary key default gen_random_uuid(),
  line_user_id text not null unique check (line_user_id ~ '^U[0-9a-f]{32}$'),
  display_name text check (display_name is null or length(display_name) <= 100),
  following boolean not null default true, -- 封鎖官方帳號時改 false
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);
alter table line_contacts enable row level security;

create table if not exists line_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references line_contacts (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  kind text not null default 'text' check (kind in ('text', 'sticker', 'image', 'video', 'audio', 'file', 'location', 'other')),
  body text check (body is null or length(body) <= 5000),
  line_message_id text unique check (line_message_id is null or length(line_message_id) <= 40), -- 防止 LINE 重送時重複存
  keyword boolean not null default false, -- 完全符合關鍵字自動回應（交給 LINE 原本的自動回應，不擬草稿）
  sent_by uuid references teachers (id) on delete set null,
  sent_via text check (sent_via is null or sent_via in ('copy', 'push')), -- copy：老師複製到 LINE App 貼上；push：後台直接送出（用 1 則額度）
  created_at timestamptz not null default now()
);
create index if not exists line_messages_contact_idx on line_messages (contact_id, created_at desc);
create index if not exists line_messages_created_idx on line_messages (created_at);
alter table line_messages enable row level security;

create table if not exists line_drafts (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references line_contacts (id) on delete cascade,
  status text not null default 'pending' check (status in ('drafting', 'pending', 'copied', 'sent', 'dismissed', 'failed')),
  draft text check (draft is null or length(draft) <= 2000),
  final_text text check (final_text is null or length(final_text) <= 2000),
  topic text check (topic is null or length(topic) <= 40),
  needs_teacher boolean not null default false, -- AI 判斷要老師親自確認（常態課程、退費、個別狀況）
  teacher_note text check (teacher_note is null or length(teacher_note) <= 500), -- AI 給老師的提醒（例：要確認的事）
  error text check (error is null or length(error) <= 300),
  last_in_at timestamptz, -- 草稿涵蓋到哪一則家長訊息
  handled_by uuid references teachers (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 同一位家長同時只會有一份待處理草稿
create unique index if not exists line_drafts_open_idx on line_drafts (contact_id) where status in ('drafting', 'pending', 'failed');
create index if not exists line_drafts_status_idx on line_drafts (status, updated_at desc);
create index if not exists line_drafts_created_idx on line_drafts (created_at);
alter table line_drafts enable row level security;

-- 刪除超過保存天數的訊息與草稿，以及沒有任何訊息、也沒有待處理草稿的好友資料；回傳刪除的訊息數
create or replace function purge_line_data(p_days int default 90)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  delete from line_messages where created_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  delete from line_drafts where created_at < now() - make_interval(days => p_days) and status not in ('drafting', 'pending', 'failed');
  delete from line_contacts c
   where c.created_at < now() - make_interval(days => p_days)
     and not exists (select 1 from line_messages m where m.contact_id = c.id)
     and not exists (select 1 from line_drafts d where d.contact_id = c.id);
  return n;
end;
$$;
revoke all on function purge_line_data(int) from public, anon, authenticated;

commit;

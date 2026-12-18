-- 玩學院整合系統：後台手機推播通知（2026-12-18，「讓老師用手機 App 進後台」對話）
--   老師在手機（主畫面 App）按「開啟通知」後，瀏覽器給一組推播訂閱資料，存在這裡。
--   報帳被退回、被排到新課程或課程時間異動時，伺服器依老師找出訂閱、送出通知。
--   一位老師可以有多台裝置；推播服務回報訂閱失效（404／410）時自動刪除。
-- 在 Supabase → SQL Editor 貼上整份執行（只需執行一次）。不會刪除既有資料。

begin;

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  device text check (device is null or length(device) <= 60), -- 例：iPhone、Android、電腦（只給老師辨認用）
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);
create index if not exists push_subscriptions_teacher_idx on push_subscriptions (teacher_id);
alter table push_subscriptions enable row level security; -- 只有後台伺服器（service role）能讀寫

commit;

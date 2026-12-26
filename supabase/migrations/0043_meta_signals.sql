-- 0043：Meta 廣告成效（2026-12-26 使用者要求裝 Meta 像素）
--   家長送出報名時，暫存 Meta 像素的瀏覽器編號（_fbp／_fbc）、IP 與瀏覽器資訊；
--   後台按「確認收款」時用來送「購買」事件給 Meta（Conversions API），送完就刪除
--   不存、也不送姓名、電話、Email、孩子資料；沒有收款的紀錄 30 天後清掉
begin;

create table if not exists meta_signals (
  code text primary key,                                         -- 報名編號（activity_bookings.code）
  fbp text check (fbp is null or length(fbp) <= 200),
  fbc text check (fbc is null or length(fbc) <= 300),
  ip text check (ip is null or length(ip) <= 64),
  user_agent text check (user_agent is null or length(user_agent) <= 400),
  page_url text check (page_url is null or length(page_url) <= 300), -- 報名頁網址（不含查詢參數）
  created_at timestamptz not null default now()
);
create index if not exists meta_signals_created on meta_signals (created_at);
alter table meta_signals enable row level security;
-- 只給伺服器（service role）讀寫，沒有開放給瀏覽器的 policy

commit;

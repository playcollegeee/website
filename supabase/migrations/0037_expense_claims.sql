-- 玩學院整合系統：老師報帳（2026-12-17，「老師報帳系統」對話）
--   老師墊款買教材、器材等 → 拍收據報帳 → 管理員或行政審核 → 核准後併入當月薪水統一轉帳 → 標記已付款
--   1. teachers.is_office：行政（可審核報帳、看報表，不是管理員）
--   2. expense_categories：報帳分類（交通先停用，使用者：未來要）
--   3. expense_claims：一張收據一筆；expense_claim_events：狀態變更紀錄（老師看得到）
--   4. 私人 bucket「receipts」：收據照片與 PDF，只有後台伺服器能讀寫
-- 在 Supabase → SQL Editor 貼上整份執行（只需執行一次）。不會刪除既有資料。

begin;

-- ---------- 1. 行政角色 ----------
alter table teachers add column if not exists is_office boolean not null default false;

-- ---------- 2. 報帳分類 ----------
create table if not exists expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 30),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table expense_categories enable row level security; -- 只有後台伺服器（service role）能讀寫

insert into expense_categories (name, sort, active) values
  ('教材耗材', 10, true),
  ('器材設備', 20, true),
  ('營隊與活動', 30, true),
  ('茶點餐飲', 40, true),
  ('文具雜支', 50, true),
  ('交通（油資、停車）', 60, false),
  ('其他', 90, true)
on conflict (name) do nothing;

-- ---------- 3. 報帳單 ----------
create table if not exists expense_claims (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teachers (id),
  spent_on date not null,
  amount int not null check (amount > 0 and amount <= 1000000), -- 新台幣元，整數
  vendor text not null check (length(vendor) between 1 and 80),
  category_id uuid references expense_categories (id) on delete set null,
  purpose text not null check (length(purpose) between 1 and 300), -- 用途、用在哪個班或活動
  invoice_no text check (invoice_no is null or invoice_no ~ '^[A-Z]{2}[0-9]{8}$'), -- 統一發票號碼
  buyer_tax_id text check (buyer_tax_id is null or buyer_tax_id ~ '^[0-9]{8}$'), -- 發票上的買方統編
  has_paper boolean not null default true, -- 有紙本正本要交回
  paper_received_at timestamptz, -- 管理員或行政確認收到正本
  note text check (note is null or length(note) <= 500),
  receipt_path text, -- receipts bucket 裡的路徑
  receipt_name text,
  receipt_mime text,
  status text not null default 'submitted'
    check (status in ('submitted', 'returned', 'approved', 'paid', 'withdrawn')),
  review_note text check (review_note is null or length(review_note) <= 500),
  reviewed_by uuid references teachers (id) on delete set null,
  reviewed_at timestamptz,
  payroll_month text check (payroll_month is null or payroll_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), -- 併入哪個月的薪水
  paid_at timestamptz,
  paid_by uuid references teachers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'paid' or (payroll_month is not null and paid_at is not null))
);
create index if not exists expense_claims_teacher_idx on expense_claims (teacher_id, created_at desc);
create index if not exists expense_claims_status_idx on expense_claims (status, created_at);
create index if not exists expense_claims_invoice_idx on expense_claims (invoice_no) where invoice_no is not null;
create index if not exists expense_claims_payroll_idx on expense_claims (payroll_month);
alter table expense_claims enable row level security;

create table if not exists expense_claim_events (
  id bigint generated always as identity primary key,
  claim_id uuid not null references expense_claims (id) on delete cascade,
  actor_id uuid references teachers (id) on delete set null,
  action text not null check (action in ('submit', 'edit', 'resubmit', 'withdraw', 'approve', 'return', 'pay', 'unpay', 'paper')),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists expense_claim_events_claim_idx on expense_claim_events (claim_id, created_at);
alter table expense_claim_events enable row level security;

-- ---------- 4. 私人 bucket：收據 ----------
-- 只有後台伺服器能讀寫；看收據時由伺服器產生限時連結。單檔最大 10 MB（照片在瀏覽器先縮小）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

commit;

-- 0032：行政會議（2026-12-06，白板第 3 批，使用者選「一個總會議頁」）
-- 不屬於課程規劃的會議（店面、招生行政、老師排班…）集中在後台「🗂️ 行政會議」一頁。
-- 做法：plans 多一種 kind「admin」，整個網站只有一份，當作行政會議的容器；
-- 會議室、白板、議程、錄音整理、待辦、決議、參考檔案都直接沿用課程規劃的資料表。
-- 需要先執行 0012～0026。在 Supabase → SQL Editor 貼上整份執行（只需執行一次）。不會刪除既有資料。

begin;

alter table plans drop constraint if exists plans_kind_check;
alter table plans add constraint plans_kind_check check (kind in ('season', 'month', 'camp', 'admin'));

-- 行政會議只能有一份
create unique index if not exists plans_one_admin on plans (kind) where kind = 'admin';

insert into plans (kind, title, status)
select 'admin', '行政會議', 'discuss'
where not exists (select 1 from plans where kind = 'admin');

commit;

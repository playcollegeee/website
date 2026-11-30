-- 冬夏令營海報（2026-11-30，「冬夏令營頁面」對話）
-- 一季一張總海報（放在官網「選一個營隊」上方），每個營隊（梯次）一張梯次海報（詳情與報名頁）
-- 格式和 photos 的元素相同：{url, path, width, height}；放在公開 bucket site-photos 的 camps/ 資料夾
alter table camp_seasons add column if not exists poster jsonb;
alter table camp_programs add column if not exists poster jsonb;

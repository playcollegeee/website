-- 營隊封面照片的顯示位置（2026-11-30，「冬夏令營頁面」對話）
-- 保留原圖，只記住老師拖曳、縮放後的位置：{x, y 0～1（對齊點）, z 1～3（放大倍數）}
-- 官網卡片與營隊詳情都用固定的直式 4:5 框，依這個位置顯示
alter table camp_programs add column if not exists cover_crop jsonb;

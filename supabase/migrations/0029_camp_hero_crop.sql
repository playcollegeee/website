-- 冬夏令營首屏照片的顯示位置（2026-11-30，「冬夏令營頁面」對話）
-- 首屏照片改成直式 4:5：預設放各梯封面；老師另外上傳的首屏照片（camp_seasons.cover_url）放最前面，
-- 也可以拖曳縮放：{x, y 0～1, z 1～3}，做法同 0028 的 camp_programs.cover_crop
alter table camp_seasons add column if not exists cover_crop jsonb;

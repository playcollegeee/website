-- 冬夏令營卡片的滑鼠預覽影片（2026-12-08，使用者要求）
-- 官網營隊卡片：電腦版滑鼠移到卡片上，鼠標旁跳出這支影片（靜音自動播放、循環）；點卡片影片就消失、打開營隊詳情
-- 存 YouTube 網址（一般影片或 Shorts 都可以），官網只取影片代碼，用 youtube-nocookie 嵌入
alter table camp_programs add column if not exists hover_video text;

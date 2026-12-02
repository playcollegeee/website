-- 0030：活動分類整理（2026-12-02 使用者決定）：全站統一用「系列」
-- 系列共 6 個：積木故事屋、樂高動滋動、節慶派對、小小職人、3D造物工作坊、成人療癒工作坊；冬夏令營維持獨立
-- 做法：
--   * activities（原本的「活動卡片」）＝系列，官網一個系列一張卡
--   * 主題 activity_themes.activity_id ＝ 屬於哪個系列（只選一個）
--   * 主題新增 in_gallery：要不要列在官網「工作坊總覽」（取代 showcase 的 3d／kids 分類）
--   * showcase、series 兩個舊欄位保留不刪，程式已不再使用
-- 名稱比對都忽略空格（例：「3D 造物工作坊」＝「3D造物工作坊」）

alter table activity_themes add column if not exists in_gallery boolean not null default false;
comment on column activity_themes.in_gallery is '列在官網工作坊總覽（0030 起取代 showcase）';
update activity_themes set in_gallery = true where showcase <> 'none';

do $$
declare
  s_story uuid;
  s_lego uuid;
  s_fest uuid;
  s_job uuid;
  s_3d uuid;
  s_adult uuid;
  s_trial uuid;
begin
  select id into s_story from activities where regexp_replace(title, '\s', '', 'g') = '積木故事屋' order by sort limit 1;
  select id into s_lego from activities where regexp_replace(title, '\s', '', 'g') = '樂高動滋動' order by sort limit 1;

  -- 3D造物工作坊（體驗與多週專題同一系列）
  select id into s_3d from activities where regexp_replace(title, '\s', '', 'g') = '3D造物工作坊' order by sort limit 1;
  if s_3d is null then
    insert into activities (title, kind, audience, audience_text, summary, tags, image_url, width, height, sort)
    values ('3D造物工作坊', 'workshop', 'kids', '國小三年級以上',
      '從設計、3D 列印到組裝，親手完成一件自己設計的作品。有半日體驗，也有連續幾週的主題專題。',
      array['3D 列印', '帶回作品'], '/images/print-proud.webp', 640, 480, 5)
    returning id into s_3d;
  end if;
  update activities set title = '3D造物工作坊' where id = s_3d;

  -- 節慶派對
  select id into s_fest from activities where regexp_replace(title, '\s', '', 'g') = '節慶派對' order by sort limit 1;
  if s_fest is null then
    insert into activities (title, kind, audience, audience_text, summary, tags, image_url, width, height, sort)
    values ('節慶派對', 'event', 'family', '3–6 歲幼兒（親子）',
      '跟著節慶一起玩積木：萬聖節、聖誕節……親子一起動手做應景作品，派對結束直接帶回家。',
      array['親子', '節慶限定', '作品帶回家'],
      (select cover_url from activity_themes where regexp_replace(title, '\s', '', 'g') = '萬聖節積木派對' limit 1),
      1100, 825, 3)
    returning id into s_fest;
  end if;

  -- 小小職人
  select id into s_job from activities where regexp_replace(title, '\s', '', 'g') in ('小小職人', '小小職人系列') order by sort limit 1;
  if s_job is null then
    insert into activities (title, kind, audience, audience_text, summary, tags, image_url, width, height, sort)
    values ('小小職人', 'event', 'family', '3–7 歲幼兒（親子）',
      '從繪本出發，變身各行各業的小小職人：先用積木組出道具，再真的動手做一次，從想像到實現。',
      array['親子', '職業體驗', '作品帶回家'],
      (select cover_url from activity_themes where regexp_replace(title, '\s', '', 'g') = '小小調飲師' limit 1),
      1100, 825, 4)
    returning id into s_job;
  end if;
  update activities set title = '小小職人' where id = s_job;

  -- 成人療癒工作坊：先建好但不顯示，內容與照片由老師在後台補齊再打開
  select id into s_adult from activities where regexp_replace(title, '\s', '', 'g') = '成人療癒工作坊' order by sort limit 1;
  if s_adult is null then
    insert into activities (title, kind, audience, audience_text, summary, tags, sort, published)
    values ('成人療癒工作坊', 'workshop', 'adult', '成人',
      '大人也需要動手玩。放下手機，專心完成一件作品，給自己一段放鬆的時間。',
      array['給大人', '療癒'], 6, false)
    returning id into s_adult;
  end if;

  -- 原本的「3D 造物體驗工作坊」卡片併入 3D造物工作坊：主題移過去、卡片先藏起來（不刪，可在後台刪）
  select id into s_trial from activities where regexp_replace(title, '\s', '', 'g') = '3D造物體驗工作坊' order by sort limit 1;
  if s_trial is not null and s_trial <> s_3d then
    update activity_themes set activity_id = s_3d where activity_id = s_trial;
    update activities set published = false where id = s_trial;
  end if;

  -- 主題歸屬
  update activity_themes set activity_id = s_3d
    where regexp_replace(title, '\s', '', 'g') in ('3D造物體驗工作坊', '飆速遙控計畫', '我的微縮城市計畫');
  update activity_themes set activity_id = s_fest where regexp_replace(title, '\s', '', 'g') = '萬聖節積木派對';
  update activity_themes set activity_id = s_job where regexp_replace(title, '\s', '', 'g') = '小小調飲師';
  update activity_themes set activity_id = s_3d where activity_id is null and showcase = '3d';
  -- 3D造物體驗工作坊也列進工作坊總覽（和多週專題放在同一個系列）
  update activity_themes set in_gallery = true where regexp_replace(title, '\s', '', 'g') = '3D造物體驗工作坊';

  -- 系列排序：故事屋 → 動滋動 → 節慶派對 → 小小職人 → 3D造物 → 成人療癒，其他卡片排在後面
  update activities set sort = sort + 100
    where id not in (coalesce(s_story, s_3d), coalesce(s_lego, s_3d), s_fest, s_job, s_3d, s_adult);
  update activities set sort = 1 where id = s_story;
  update activities set sort = 2 where id = s_lego;
  update activities set sort = 3 where id = s_fest;
  update activities set sort = 4 where id = s_job;
  update activities set sort = 5 where id = s_3d;
  update activities set sort = 6 where id = s_adult;
end $$;

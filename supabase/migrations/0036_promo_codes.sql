-- 0036：朋友介紹優惠碼（2026-12-14 使用者要求：朋友介紹來的報名可以折價）
--   1. promo_codes：老師在後台幫每位介紹的朋友建一組碼（期間、使用上限、可否和早鳥／多梯優惠併用）
--   2. activity_runs.promo_amount：每個活動／營隊梯次各自的「朋友介紹優惠」每位折抵金額（使用者：不同的課程優惠要不同）；0＝這個活動不折
--   3. activity_bookings 記錄用了哪一組碼（promo_code_id）與這筆折了多少（promo_discount）
--   3. book_activity 多收一個 promo_code：在資料庫裡鎖住這組碼、檢查期限與上限後才折抵，網頁傳來的金額不採用

create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),        -- 一律存大寫英數，家長輸入不分大小寫
  referrer text not null default '',                                  -- 介紹人（只有後台看得到）
  starts_on date,                                                     -- 開始日（台灣日期，含當天；空白＝不限）
  ends_on date,                                                       -- 結束日（含當天；空白＝不限）
  max_uses int check (max_uses is null or max_uses > 0),              -- 最多幾次報名可以用（一次報名多梯次算一次；空白＝不限）
  stackable boolean not null default false,                           -- 可以和早鳥價、多梯優惠一起用
  active boolean not null default true,
  note text,
  created_by uuid references teachers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 只有伺服器（service key）讀寫
alter table promo_codes enable row level security;

alter table activity_runs add column if not exists promo_amount int not null default 0 check (promo_amount >= 0 and promo_amount <= 100000);

alter table activity_bookings add column if not exists promo_code_id uuid references promo_codes (id) on delete set null;
alter table activity_bookings add column if not exists promo_discount int not null default 0 check (promo_discount >= 0);
create index if not exists activity_bookings_promo on activity_bookings (promo_code_id) where promo_code_id is not null;

create or replace function book_activity(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_slot activity_slots;
  v_run activity_runs;
  v_price jsonb;
  v_items jsonb;
  v_item jsonb;
  v_n int;
  v_label text := '';
  v_first_key text;
  v_claims boolean := false;
  v_qty int := greatest(1, least(10, coalesce((p->>'qty')::int, 1)));
  v_seats int;
  v_amount int;
  v_used int;
  v_status text;
  v_phone text := regexp_replace(coalesce(p->>'phone', ''), '[^0-9+]', '', 'g');
  v_family uuid;
  v_booking uuid;
  v_person uuid;
  v_returning boolean;
  v_person_json jsonb;
  v_i int := 0;
  v_sy int := school_year();
  v_kind text;
  v_name text;
  v_grade int;
  v_discount int := greatest(0, coalesce((p->>'discount')::int, 0));
  v_promo promo_codes;
  v_promo_code text := upper(regexp_replace(coalesce(p->>'promo_code', ''), '[^A-Za-z0-9]', '', 'g'));
  v_promo_off int := 0;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_early boolean;
begin
  select * into v_slot from activity_slots where id = (p->>'slot_id')::uuid for update;
  if not found then raise exception '找不到這個場次'; end if;
  select * into v_run from activity_runs where id = v_slot.run_id;
  if v_run.status <> 'open' then raise exception '這個活動目前沒有開放報名'; end if;
  if v_slot.state = 'cancelled' then raise exception '這個場次已停課'; end if;
  if v_run.deadline is not null and (now() at time zone 'Asia/Taipei')::date > v_run.deadline then
    raise exception '報名已截止';
  end if;
  if length(v_phone) < 8 then raise exception '電話格式看起來不正確'; end if;

  -- 方案可以複選：items = [{key, qty}]；舊格式（price_key＋qty）也接受
  v_items := case when jsonb_typeof(p->'items') = 'array' and jsonb_array_length(p->'items') > 0 then p->'items'
                  else jsonb_build_array(jsonb_build_object('key', p->>'price_key', 'qty', v_qty)) end;
  v_seats := 0; v_amount := 0;
  for v_item in select * from jsonb_array_elements(v_items) loop
    v_n := greatest(0, least(10, coalesce((v_item->>'qty')::int, 0)));
    continue when v_n = 0;
    select e into v_price from jsonb_array_elements(v_run.prices) e where e->>'key' = v_item->>'key';
    if v_price is null then raise exception '請選擇報名方案'; end if;
    v_seats := v_seats + greatest(1, coalesce((v_price->>'seats')::int, 1)) * v_n;
    v_amount := v_amount + greatest(0, coalesce((v_price->>'amount')::int, 0)) * v_n;
    v_label := v_label || case when v_label = '' then '' else '＋' end || (v_price->>'label') || '×' || v_n;
    v_first_key := coalesce(v_first_key, v_price->>'key');
    v_claims := v_claims or coalesce((v_price->>'returning_only')::boolean, false);
  end loop;
  if v_seats = 0 then raise exception '請選擇報名方案'; end if;
  -- 0035：冬夏令營一次報名多梯次，第二梯起每人折抵固定金額（伺服器依這一季的 multi_discounts 傳入）
  if v_discount > 0 then
    v_amount := greatest(0, v_amount - v_discount * v_seats);
    v_label := v_label || '（多梯優惠 −' || v_discount || '／人）';
  end if;
  -- 0036：朋友介紹優惠碼（鎖住這組碼，避免同時報名超過使用上限）
  if v_promo_code <> '' then
    select * into v_promo from promo_codes where code = v_promo_code for update;
    if not found or not v_promo.active then raise exception '找不到這組優惠碼，請確認後再送出，或清掉優惠碼直接報名'; end if;
    if v_promo.starts_on is not null and v_today < v_promo.starts_on then raise exception '這組優惠碼還沒開始，請清掉優惠碼直接報名'; end if;
    if v_promo.ends_on is not null and v_today > v_promo.ends_on then raise exception '這組優惠碼已經過期，請清掉優惠碼直接報名'; end if;
    -- 使用上限：一次報名多梯次（同一個查詢金鑰）算一次；取消、退款的不算
    if v_promo.max_uses is not null and (
      select count(distinct token) from activity_bookings
       where promo_code_id = v_promo.id and status not in ('cancelled', 'refunded') and token <> coalesce(p->>'token', '')
    ) >= v_promo.max_uses then
      raise exception '這組優惠碼已經用完了，請清掉優惠碼直接報名';
    end if;
    -- 折抵金額看這個活動自己的設定（0＝不折）；不能併用的碼遇到早鳥價或多梯優惠也不折，兩種情況都只記介紹人
    v_early := exists (select 1 from jsonb_array_elements(v_items) e where e->>'key' = 'early' and coalesce((e->>'qty')::int, 0) > 0);
    if v_promo.stackable or (v_discount = 0 and not v_early) then
      v_promo_off := least(v_amount, coalesce(v_run.promo_amount, 0) * v_seats);
      v_amount := v_amount - v_promo_off;
      if v_promo_off > 0 then
        v_label := v_label || '（朋友介紹優惠 −' || v_run.promo_amount || '／人）';
      end if;
    end if;
  end if;
  if v_seats > 20 then raise exception '一次最多報名 20 位，人數較多請私訊我們'; end if;
  if jsonb_array_length(coalesce(p->'people', '[]')) <> v_seats and v_run.unit = 'person' then
    raise exception '參加者人數要和方案一致（% 位）', v_seats;
  end if;
  if jsonb_array_length(coalesce(p->'people', '[]')) < 1 then raise exception '請填寫參加者'; end if;

  select coalesce(sum(seats), 0) into v_used from activity_bookings
   where slot_id = v_slot.id and status in ('registered', 'pending', 'paid');
  if v_used + v_seats > v_slot.capacity then
    if not v_slot.waitlist then raise exception '這個場次已額滿'; end if;
    v_status := 'waitlist';
  elsif v_run.pay_mode = 'after_confirm' and v_slot.state <> 'confirmed' then
    v_status := 'registered';
  else
    v_status := 'pending';
  end if;

  -- 名單：同一支電話視為同一個家庭，更新最新的聯絡資料
  insert into contact_families as f (phone, name, email, social_name, marketing, marketing_at, photo_ok)
  values (v_phone, p->>'contact_name', nullif(p->>'email', ''), nullif(p->>'social_name', ''),
          coalesce((p->>'marketing')::boolean, false),
          case when coalesce((p->>'marketing')::boolean, false) then now() end,
          coalesce((p->>'photo_ok')::boolean, false))
  on conflict (phone) do update set
    name = excluded.name,
    email = coalesce(excluded.email, f.email),
    social_name = coalesce(excluded.social_name, f.social_name),
    -- 同意收訊息：這次有勾就記同意；沒勾不會取消以前的同意（要取消請家長告知，由老師在名單裡改）
    marketing = f.marketing or excluded.marketing,
    marketing_at = case when excluded.marketing and not f.marketing then now() else f.marketing_at end,
    photo_ok = excluded.photo_ok,
    last_seen = now()
  returning id into v_family;

  -- 舊生：這個家庭以前在「別的開課」有已確認的報名
  v_returning := exists (select 1 from activity_bookings where family_id = v_family and status = 'paid' and run_id <> v_run.id);

  insert into activity_bookings (code, token, run_id, slot_id, family_id, status, price_key, price_label, qty, seats, amount,
    claims_returning, is_returning, contact_name, phone, email, social_name, answers, message,
    refund_ack_at, consent_version, photo_ok, marketing, items, promo_code_id, promo_discount)
  values (p->>'code', p->>'token', v_run.id, v_slot.id, v_family, v_status, v_first_key, v_label, 1, v_seats, v_amount,
    v_claims, v_returning, p->>'contact_name', v_phone,
    nullif(p->>'email', ''), nullif(p->>'social_name', ''), coalesce(p->'answers', '{}'), nullif(p->>'message', ''),
    now(), p->>'consent_version', coalesce((p->>'photo_ok')::boolean, false), coalesce((p->>'marketing')::boolean, false), v_items,
    v_promo.id, v_promo_off)
  returning id into v_booking;

  for v_person_json in select * from jsonb_array_elements(p->'people') loop
    v_kind := case when v_person_json->>'kind' = 'adult' then 'adult' else 'child' end;
    v_name := left(trim(coalesce(v_person_json->>'name', '')), 40);
    v_grade := nullif(v_person_json->>'grade', '')::int;
    if v_name = '' then raise exception '請填寫每一位參加者的姓名'; end if;
    insert into contact_people as cp (family_id, kind, name, grade, grade_year)
    values (v_family, v_kind, v_name, v_grade, case when v_grade is not null then v_sy end)
    on conflict (family_id, kind, name) do update set
      grade = coalesce(excluded.grade, cp.grade),
      grade_year = case when excluded.grade is not null then excluded.grade_year else cp.grade_year end
    returning id into v_person;
    insert into activity_booking_people (booking_id, person_id, kind, name, grade, care_notes, care_consent_at, sort)
    values (v_booking, v_person, v_kind, v_name, v_grade,
            nullif(left(coalesce(v_person_json->>'care_notes', ''), 300), ''),
            case when nullif(v_person_json->>'care_notes', '') is not null and coalesce((v_person_json->>'care_consent')::boolean, false) then now() end,
            v_i);
    v_i := v_i + 1;
  end loop;

  return jsonb_build_object('code', p->>'code', 'status', v_status, 'amount', v_amount, 'promo_discount', v_promo_off);
end $$;

revoke all on function book_activity(jsonb) from public, anon, authenticated;

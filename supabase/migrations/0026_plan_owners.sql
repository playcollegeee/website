-- 0026：課程規劃與會議議程的負責老師可以複選（2026-11-29 使用者要求）
-- 做法和 0024 的時程、待辦一樣：新增 owner_ids（uuid[]），舊欄位 owner_id 保留並自動同步成第一位，
-- 所以舊的嵌入 teachers!plans_owner_id_fkey 照常能用。
alter table plans add column if not exists owner_ids uuid[] not null default '{}';
update plans set owner_ids = array[owner_id] where owner_id is not null and cardinality(owner_ids) = 0;
create index if not exists plans_owner_ids_idx on plans using gin (owner_ids);

create or replace function plans_sync_owners() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(cardinality(new.owner_ids), 0) > 0 then new.owner_id := new.owner_ids[1];
    elsif new.owner_id is not null then new.owner_ids := array[new.owner_id];
    else new.owner_ids := '{}'; end if;
  elsif new.owner_ids is distinct from old.owner_ids then
    new.owner_ids := coalesce(new.owner_ids, '{}');
    new.owner_id := new.owner_ids[1];
  elsif new.owner_id is distinct from old.owner_id then
    new.owner_ids := case when new.owner_id is null then '{}'::uuid[] else array[new.owner_id] end;
  end if;
  return new;
end $$;
drop trigger if exists plans_sync_owners on plans;
create trigger plans_sync_owners before insert or update on plans
  for each row execute function plans_sync_owners();

-- 會議議程的負責老師也可以複選（2026-11-29 使用者要求，同一套做法）
alter table meeting_agenda add column if not exists owner_ids uuid[] not null default '{}';
update meeting_agenda set owner_ids = array[owner_id] where owner_id is not null and cardinality(owner_ids) = 0;

create or replace function meeting_agenda_sync_owners() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(cardinality(new.owner_ids), 0) > 0 then new.owner_id := new.owner_ids[1];
    elsif new.owner_id is not null then new.owner_ids := array[new.owner_id];
    else new.owner_ids := '{}'; end if;
  elsif new.owner_ids is distinct from old.owner_ids then
    new.owner_ids := coalesce(new.owner_ids, '{}');
    new.owner_id := new.owner_ids[1];
  elsif new.owner_id is distinct from old.owner_id then
    new.owner_ids := case when new.owner_id is null then '{}'::uuid[] else array[new.owner_id] end;
  end if;
  return new;
end $$;
drop trigger if exists meeting_agenda_sync_owners on meeting_agenda;
create trigger meeting_agenda_sync_owners before insert or update on meeting_agenda
  for each row execute function meeting_agenda_sync_owners();

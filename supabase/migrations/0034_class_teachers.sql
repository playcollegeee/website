-- 0034：開班的授課老師可以複選（2026-12-10 使用者決定，例如主教＋助教）
-- 做法和 0024、0026 一樣：新增 teacher_ids（uuid[]），第一位是主教老師；
-- 舊欄位 teacher_id 保留並由觸發器自動同步成第一位，所以舊的嵌入 classes → teachers 照常能用，
-- 之後算老師鐘點費時，第一位當主教、其他當協同／助教。
alter table classes add column if not exists teacher_ids uuid[] not null default '{}';
update classes set teacher_ids = array[teacher_id] where teacher_id is not null and cardinality(teacher_ids) = 0;
create index if not exists classes_teacher_ids_idx on classes using gin (teacher_ids);

create or replace function classes_sync_teachers() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(cardinality(new.teacher_ids), 0) > 0 then new.teacher_id := new.teacher_ids[1];
    elsif new.teacher_id is not null then new.teacher_ids := array[new.teacher_id];
    else new.teacher_ids := '{}'; end if;
  elsif new.teacher_ids is distinct from old.teacher_ids then
    new.teacher_ids := coalesce(new.teacher_ids, '{}');
    new.teacher_id := new.teacher_ids[1];
  elsif new.teacher_id is distinct from old.teacher_id then
    new.teacher_ids := case when new.teacher_id is null then '{}'::uuid[] else array[new.teacher_id] end;
  end if;
  return new;
end $$;
drop trigger if exists classes_sync_teachers on classes;
create trigger classes_sync_teachers before insert or update on classes
  for each row execute function classes_sync_teachers();

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorOf, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert, sbPatch, sbRpc } from "@/lib/supabase";
import { CLASS_KIND, LEVEL_NAME, MAJOR_NAME, fmtDateTime, fromTaipeiLocal, optStr, str } from "@/lib/admin";
import { notifyTeachers } from "@/lib/push";

// 手機推播（2026-12-18）：排到新課程、加開或改期時通知授課老師（操作的人自己不通知）
async function classInfo(id: string) {
  const rows = await sbGet<{ name: string; teacher_ids: string[] | null; teacher_id: string | null }[]>(
    `classes?id=eq.${id}&select=name,teacher_ids,teacher_id`,
  ).catch(() => []);
  const c = rows[0];
  return c ? { name: c.name, teachers: c.teacher_ids?.length ? c.teacher_ids : c.teacher_id ? [c.teacher_id] : [] } : null;
}
const others = (ids: string[], me: string) => ids.filter((id) => id !== me);

// 授課老師（0034 起可以複選）：依點選順序，第一位是主教；去掉重複、最多 6 位、都要是在職老師
async function classTeachers(fd: FormData): Promise<string[]> {
  const ids = [...new Set(fd.getAll("teacher_ids").map(String).filter(isUuid))].slice(0, 6);
  if (!ids.length) return [];
  const ok = new Set((await sbGet<{ id: string }[]>(`teachers?id=in.(${ids.join(",")})&active=eq.true&select=id`)).map((t) => t.id));
  return ids.filter((id) => ok.has(id));
}

const int = (v: string, min: number, max: number, dflt: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : dflt;
};

export async function createClass(fd: FormData) {
  const staff = await requireStaff();

  // 1. 課程系列：選現有的，或當場新增
  let courseId = str(fd, "course_id", 40);
  if (courseId === "new") {
    const title = str(fd, "course_title", 60);
    const kind = str(fd, "course_kind", 20);
    const major = str(fd, "course_major", 10);
    const levels = fd.getAll("course_levels").map(String).filter((l) => LEVEL_NAME[l]);
    if (!title || !CLASS_KIND[kind] || levels.length === 0) throw new Error("請填寫新課程的名稱、類型與適合階段");
    const c = await sbInsert<{ id: string }>("courses", {
      title, kind, major: MAJOR_NAME[major] ? major : null, levels, published: false,
    });
    courseId = c.id;
    await audit(actorOf(staff), "course.create", `courses:${c.id}`, { title });
  }
  if (!isUuid(courseId)) throw new Error("請選擇課程");

  const name = str(fd, "name", 60);
  if (!name) throw new Error("請填寫班名");
  const first = fromTaipeiLocal(str(fd, "first", 20));
  if (!first) throw new Error("請填寫第一堂的日期時間");
  const count = int(str(fd, "count", 3), 1, 60, 12);
  const minutes = int(str(fd, "minutes", 3), 15, 480, 90);
  const every = int(str(fd, "every", 3), 1, 31, 7);
  const teacherIds = await classTeachers(fd);

  const cl = await sbInsert<{ id: string }>("classes", {
    course_id: courseId,
    // 觸發器會把第一位寫回 teacher_id
    teacher_ids: teacherIds,
    name,
    room: optStr(fd, "room", 20),
    capacity: int(str(fd, "capacity", 3), 1, 100, 8),
    starts_on: first.toISOString().slice(0, 10),
    ends_on: new Date(first.getTime() + (count - 1) * every * 86400000 + 86400000).toISOString().slice(0, 10),
    note: optStr(fd, "note", 500),
  });
  await sbRpc("generate_sessions", { p_class: cl.id, p_first: first.toISOString(), p_count: count, p_minutes: minutes, p_every_days: every });
  await audit(actorOf(staff), "class.create", `classes:${cl.id}`, { name, count });
  notifyTeachers(others(teacherIds, staff.id), {
    title: `你有新課程：${name}`,
    body: `第一堂 ${fmtDateTime(first)}，共 ${count} 堂`,
    url: `/admin/classes/${cl.id}`,
    tag: `class-${cl.id}`,
  });
  revalidatePath("/admin/classes");
  redirect(`/admin/classes/${cl.id}`);
}

export async function updateClass(fd: FormData) {
  const staff = await requireStaff();
  const id = str(fd, "id", 40);
  if (!isUuid(id)) throw new Error("資料不正確");
  const before = await classInfo(id);
  const teacherIds = await classTeachers(fd);
  await sbPatch(`classes?id=eq.${id}`, {
    name: str(fd, "name", 60) || undefined,
    teacher_ids: teacherIds,
    room: optStr(fd, "room", 20),
    capacity: int(str(fd, "capacity", 3), 1, 100, 8),
    note: optStr(fd, "note", 500),
  });
  await audit(actorOf(staff), "class.update", `classes:${id}`);
  // 新加進來的授課老師
  const added = others(teacherIds.filter((t) => !before?.teachers.includes(t)), staff.id);
  if (added.length) {
    const next = await sbGet<{ starts_at: string }[]>(
      `sessions?class_id=eq.${id}&starts_at=gte.${new Date().toISOString()}&order=starts_at&limit=1&select=starts_at`,
    ).catch(() => []);
    const name = str(fd, "name", 60) || before?.name || "課程";
    notifyTeachers(added, {
      title: `你被排進課程：${name}`,
      body: next[0] ? `下一堂 ${fmtDateTime(next[0].starts_at)}` : "點開看課程內容",
      url: `/admin/classes/${id}`,
      tag: `class-${id}`,
    });
  }
  revalidatePath(`/admin/classes/${id}`);
}

// 調整單一堂次時間（例如颱風假改期）
export async function moveSession(fd: FormData) {
  const staff = await requireStaff();
  const id = str(fd, "id", 40);
  const start = fromTaipeiLocal(str(fd, "start", 20));
  if (!isUuid(id) || !start) throw new Error("資料不正確");
  const rows = await sbGet<{ starts_at: string; ends_at: string; class_id: string }[]>(`sessions?id=eq.${id}&select=starts_at,ends_at,class_id`);
  const s = rows[0];
  if (!s) throw new Error("找不到堂次");
  const len = new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime();
  await sbPatch(`sessions?id=eq.${id}`, { starts_at: start.toISOString(), ends_at: new Date(start.getTime() + len).toISOString() });
  await audit(actorOf(staff), "session.move", `sessions:${id}`, { from: s.starts_at, to: start.toISOString() });
  const c = await classInfo(s.class_id);
  if (c)
    notifyTeachers(others(c.teachers, staff.id), {
      title: `上課時間異動：${c.name}`,
      body: `${fmtDateTime(s.starts_at)} → 改到 ${fmtDateTime(start)}`,
      url: `/admin/sessions/${id}`,
      tag: `session-${id}`,
    });
  revalidatePath(`/admin/classes/${s.class_id}`);
  revalidatePath(`/admin/sessions/${id}`);
}

// 加開一堂（補課）
export async function addSession(fd: FormData) {
  const staff = await requireStaff();
  const classId = str(fd, "class_id", 40);
  const start = fromTaipeiLocal(str(fd, "start", 20));
  const minutes = int(str(fd, "minutes", 3), 15, 480, 90);
  if (!isUuid(classId) || !start) throw new Error("請填寫日期時間");
  const s = await sbInsert<{ id: string }>("sessions", {
    class_id: classId, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + minutes * 60000).toISOString(),
  });
  await audit(actorOf(staff), "session.add", `sessions:${s.id}`, { class: classId });
  const c = await classInfo(classId);
  if (c)
    notifyTeachers(others(c.teachers, staff.id), {
      title: `加開一堂：${c.name}`,
      body: fmtDateTime(start),
      url: `/admin/sessions/${s.id}`,
      tag: `session-${s.id}`,
    });
  revalidatePath(`/admin/classes/${classId}`);
}

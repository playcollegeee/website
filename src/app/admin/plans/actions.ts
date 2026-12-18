"use server";

import { revalidatePath } from "next/cache";
import { actorOf, requireStaff, type Staff } from "@/lib/staff";
import { audit, isUuid, sbDelete, sbGet, sbInsert, sbPatch } from "@/lib/supabase";
import { PLAN_KINDS, PLAN_STATUS, SECTIONS, VOTES_PER_PLAN, autoTitle, campType, canDecidePlan, canEditPlan, itemTeachers, monthRange, taskAssignees, MAJOR_LESSONS } from "@/lib/plans";

type Result = { ok: boolean; message: string };
const fail = (e: unknown): Result => ({ ok: false, message: e instanceof Error ? e.message : "儲存失敗，請再試一次" });
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const refresh = (planId: string) => {
  revalidatePath(`/admin/plans/${planId}`);
  revalidatePath("/admin/plans");
  revalidatePath("/admin/meetings/[id]", "page"); // 會議室也顯示同一份規劃的資料
};

// 在會議室裡新增的留言、決議、待辦，記下是哪一場會議（0019）；會議要屬於同一份規劃
async function meetingOf(meetingId: string | undefined, planId: string) {
  if (!meetingId) return null;
  if (!isUuid(meetingId)) throw new Error("資料不正確");
  const m = await sbGet<{ plan_id: string | null }[]>(`meetings?id=eq.${meetingId}&select=plan_id`);
  if (m[0]?.plan_id !== planId) throw new Error("找不到這場會議");
  return meetingId;
}

async function loadPlan(id: string) {
  if (!isUuid(id)) throw new Error("資料不正確");
  const rows = await sbGet<{ id: string; kind: string; owner_id: string | null; owner_ids?: string[] | null; created_by: string | null }[]>(
    `plans?id=eq.${id}&select=id,kind,owner_id,owner_ids,created_by`,
  );
  if (!rows[0]) throw new Error("找不到這份規劃，可能已被刪除");
  return rows[0];
}
async function mustEdit(id: string, staff: Staff) {
  const p = await loadPlan(id);
  if (!canEditPlan(p, staff)) throw new Error("只有負責老師、建立者或管理員可以修改規劃");
  return p;
}
// 多位老師（0024）：去掉重複、最多 8 位，每位都要是在職老師
async function teachersOk(ids: unknown): Promise<string[]> {
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && x !== ""))].slice(0, 8);
  if (!list.length) return [];
  if (!list.every(isUuid)) throw new Error("老師資料不正確");
  const t = await sbGet<{ id: string }[]>(`teachers?id=in.(${list.join(",")})&active=eq.true&select=id`);
  if (t.length !== list.length) throw new Error("找不到其中一位老師");
  return list;
}
async function teacherOk(id: string | null) {
  if (!id) return null;
  if (!isUuid(id)) throw new Error("老師資料不正確");
  const t = await sbGet<{ id: string }[]>(`teachers?id=eq.${id}&active=eq.true&select=id`);
  if (!t[0]) throw new Error("找不到這位老師");
  return id;
}

// ---------- 規劃本身 ----------
// 新增：只選時間，名稱自動產生；主題討論完再填
export async function createPlan(input: {
  kind: string; start: string; end: string; month: string; summary: string;
}): Promise<Result & { id?: string }> {
  try {
    const staff = await requireStaff();
    const kind = input.kind;
    if (!PLAN_KINDS.some((k) => k.value === kind)) return { ok: false, message: "種類不正確" };
    let start: string | null = isDate(input.start) ? input.start : null;
    let end: string | null = isDate(input.end) ? input.end : null;
    if (kind === "month") {
      const r = monthRange(input.month);
      if (!r) return { ok: false, message: "請選擇月份" };
      start = r.start;
      end = r.end;
    }
    if (!start) return { ok: false, message: "請選擇開始日期" };
    if (kind === "camp" && !end) return { ok: false, message: "請選擇營隊的結束日期" };
    if (end && end < start) return { ok: false, message: "結束日期不能早於開始日期" };
    let campCount = 0;
    if (kind === "camp") {
      const prefix = `${start.slice(0, 4)}${campType(start)}`;
      campCount = (await sbGet<{ id: string }[]>(`plans?kind=eq.camp&title=like.${encodeURIComponent(prefix + "*")}&select=id`)).length;
    }
    const title = autoTitle(kind, start, campCount);
    const p = await sbInsert<{ id: string }>("plans", {
      kind, title, start_date: start, end_date: end,
      summary: text(input.summary, 3000) || null,
      owner_id: staff.id, created_by: staff.id, updated_by: staff.id, status: "idea",
    });
    await audit(actorOf(staff), "plan.create", `plans:${p.id}`, { kind, title });
    revalidatePath("/admin/plans");
    return { ok: true, message: "已建立", id: p.id };
  } catch (e) {
    return fail(e);
  }
}

export async function updatePlan(input: {
  id: string; title: string; theme: string; start: string; end: string; summary: string; ownerIds: string[];
}): Promise<Result> {
  try {
    const staff = await requireStaff();
    const cur = await mustEdit(input.id, staff);
    const title = text(input.title, 80);
    if (!title) return { ok: false, message: "請填寫名稱" };
    const start = isDate(input.start) ? input.start : null;
    const end = isDate(input.end) ? input.end : null;
    if (start && end && end < start) return { ok: false, message: "結束日期不能早於開始日期" };
    const patch = {
      title, start_date: start, end_date: end, summary: text(input.summary, 3000) || null,
      owner_ids: await teachersOk(input.ownerIds), updated_by: staff.id, updated_at: new Date().toISOString(),
      // 月份主題的主題由兩個系列自動組成（seriesActions.ts），這裡不覆蓋
      ...(cur.kind === "month" ? {} : { theme: text(input.theme, 80) || null }),
    };
    await sbPatch(`plans?id=eq.${input.id}`, patch);
    await audit(actorOf(staff), "plan.update", `plans:${input.id}`, { title });
    refresh(input.id);
    return { ok: true, message: "已儲存" };
  } catch (e) {
    return fail(e);
  }
}

export async function setPlanStatus(id: string, status: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    await mustEdit(id, staff);
    if (!PLAN_STATUS.some((s) => s.value === status)) return { ok: false, message: "狀態不正確" };
    await sbPatch(`plans?id=eq.${id}`, { status, updated_by: staff.id, updated_at: new Date().toISOString() });
    await audit(actorOf(staff), "plan.status", `plans:${id}`, { status });
    refresh(id);
    return { ok: true, message: "已更新狀態" };
  } catch (e) {
    return fail(e);
  }
}

// 刪除整份規劃（含內容、留言、待辦）：只有管理員
export async function deletePlan(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    if (!staff.is_admin) return { ok: false, message: "只有管理員可以刪除規劃" };
    await loadPlan(id);
    await sbDelete(`plans?id=eq.${id}`);
    await audit(actorOf(staff), "plan.delete", `plans:${id}`, {});
    revalidatePath("/admin/plans");
    return { ok: true, message: "已刪除" };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 規劃內容 ----------
export async function saveItem(input: {
  planId: string; id?: string; section: string; seq?: number; day?: string; slot?: string;
  title: string; lessonId: string; teacherIds?: string[]; teacherId?: string; notes: string;
}): Promise<Result & { id?: string }> {
  try {
    const staff = await requireStaff();
    const plan = await loadPlan(input.planId);
    const sec = SECTIONS[input.section];
    if (!sec || sec.kind !== plan.kind) return { ok: false, message: "區塊不正確" };
    const isMajor = input.section.startsWith("major_");
    const seq = isMajor ? Number(input.seq) : Number(input.seq ?? 0) || 0;
    if (isMajor && !(Number.isInteger(seq) && seq >= 1 && seq <= MAJOR_LESSONS)) return { ok: false, message: "堂次不正確" };
    const day = isDate(input.day) ? input.day : null;
    const slot = input.section === "camp" ? (input.slot === "pm" ? "pm" : "am") : null;
    if (input.section === "camp" && !day) return { ok: false, message: "營隊要有日期" };

    // 找既有的那一筆（主修用堂次、營隊用日期＋時段、其他用 id）
    type Ex = { id: string; teacher_id: string | null; teacher_ids?: string[] | null };
    let existing: Ex | undefined;
    if (input.id && isUuid(input.id)) {
      existing = (await sbGet<(Ex & { plan_id: string })[]>(
        `plan_items?id=eq.${input.id}&select=id,teacher_id,teacher_ids,plan_id`,
      )).find((x) => x.plan_id === plan.id);
      if (!existing) return { ok: false, message: "找不到這一項，可能已被刪除" };
    } else if (isMajor) {
      existing = (await sbGet<Ex[]>(
        `plan_items?plan_id=eq.${plan.id}&section=eq.${input.section}&seq=eq.${seq}&select=id,teacher_id,teacher_ids`,
      ))[0];
    } else if (input.section === "camp") {
      existing = (await sbGet<Ex[]>(
        `plan_items?plan_id=eq.${plan.id}&section=eq.camp&day=eq.${day}&slot=eq.${slot}&select=id,teacher_id,teacher_ids`,
      ))[0];
    }
    // 權限：可以改規劃的人；或這一項的負責老師
    if (!canEditPlan(plan, staff) && !(existing && itemTeachers(existing).includes(staff.id))) {
      return { ok: false, message: "只有規劃的負責老師、建立者、管理員，或這一項的負責老師可以修改" };
    }
    let lessonId: string | null = null;
    if (input.lessonId) {
      if (!isUuid(input.lessonId)) return { ok: false, message: "教案資料不正確" };
      const l = await sbGet<{ id: string }[]>(`lessons?id=eq.${input.lessonId}&select=id`);
      if (!l[0]) return { ok: false, message: "找不到這個教案" };
      lessonId = input.lessonId;
    }
    const row = {
      title: text(input.title, 120) || null, lesson_id: lessonId,
      // 觸發器會把第一位寫回 teacher_id
      teacher_ids: await teachersOk(input.teacherIds ?? (input.teacherId ? [input.teacherId] : [])),
      notes: text(input.notes, 3000) || null, day, slot, updated_by: staff.id, updated_at: new Date().toISOString(),
    };
    let id = existing?.id;
    if (id) {
      await sbPatch(`plan_items?id=eq.${id}`, row);
    } else {
      const it = await sbInsert<{ id: string }>("plan_items", { ...row, plan_id: plan.id, section: input.section, seq });
      id = it.id;
    }
    await audit(actorOf(staff), "plan.item_save", `plan_items:${id}`, { plan: plan.id, section: input.section });
    refresh(plan.id);
    return { ok: true, message: "已儲存", id };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteItem(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    if (!isUuid(id)) return { ok: false, message: "資料不正確" };
    const it = (await sbGet<{ plan_id: string }[]>(`plan_items?id=eq.${id}&select=plan_id`))[0];
    if (!it) return { ok: false, message: "找不到這一項" };
    await mustEdit(it.plan_id, staff);
    await sbDelete(`plan_items?id=eq.${id}`);
    await audit(actorOf(staff), "plan.item_delete", `plan_items:${id}`, { plan: it.plan_id });
    refresh(it.plan_id);
    return { ok: true, message: "已刪除" };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 留言、決議 ----------
// 所有老師都能留言、回覆；只能改自己的；刪除只有管理員；標成「決議」限可修改規劃的人
export async function addComment(input: { planId: string; itemId?: string; ideaId?: string; parentId?: string; body: string; meetingId?: string }): Promise<Result> {
  try {
    const staff = await requireStaff();
    const plan = await loadPlan(input.planId);
    const meetingId = await meetingOf(input.meetingId, plan.id);
    const body = text(input.body, 3000);
    if (!body) return { ok: false, message: "請輸入留言" };
    let itemId: string | null = null;
    let ideaId: string | null = null;
    let parentId: string | null = null;
    if (input.ideaId) {
      if (!isUuid(input.ideaId)) return { ok: false, message: "資料不正確" };
      const idea = await sbGet<{ plan_id: string }[]>(`plan_ideas?id=eq.${input.ideaId}&select=plan_id`);
      if (idea[0]?.plan_id !== plan.id) return { ok: false, message: "找不到這個點子" };
      ideaId = input.ideaId;
    }
    if (input.itemId) {
      if (!isUuid(input.itemId)) return { ok: false, message: "資料不正確" };
      const it = await sbGet<{ plan_id: string }[]>(`plan_items?id=eq.${input.itemId}&select=plan_id`);
      if (it[0]?.plan_id !== plan.id) return { ok: false, message: "找不到這一項" };
      itemId = input.itemId;
    }
    if (input.parentId) {
      if (!isUuid(input.parentId)) return { ok: false, message: "資料不正確" };
      const c = await sbGet<{ plan_id: string; item_id: string | null; idea_id: string | null; parent_id: string | null }[]>(
        `plan_comments?id=eq.${input.parentId}&select=plan_id,item_id,idea_id,parent_id`,
      );
      if (c[0]?.plan_id !== plan.id) return { ok: false, message: "找不到要回覆的留言" };
      parentId = c[0].parent_id ?? input.parentId; // 只有一層回覆
      itemId = c[0].item_id;
      ideaId = c[0].idea_id;
    }
    const c = await sbInsert<{ id: string }>("plan_comments", {
      plan_id: plan.id, item_id: itemId, ...(ideaId ? { idea_id: ideaId } : {}), ...(meetingId ? { meeting_id: meetingId } : {}),
      parent_id: parentId, body, author_id: staff.id,
    });
    await audit(actorOf(staff), "plan.comment", `plan_comments:${c.id}`, { plan: plan.id });
    refresh(plan.id);
    return { ok: true, message: "已送出" };
  } catch (e) {
    return fail(e);
  }
}

async function loadComment(id: string) {
  if (!isUuid(id)) throw new Error("資料不正確");
  const c = (await sbGet<{ id: string; plan_id: string; author_id: string | null; is_decision: boolean }[]>(
    `plan_comments?id=eq.${id}&select=id,plan_id,author_id,is_decision`,
  ))[0];
  if (!c) throw new Error("找不到這則留言，可能已被刪除");
  return c;
}

export async function editComment(id: string, body: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const c = await loadComment(id);
    if (!staff.is_admin && c.author_id !== staff.id) return { ok: false, message: "只能修改自己的留言" };
    const b = text(body, 3000);
    if (!b) return { ok: false, message: "請輸入留言" };
    await sbPatch(`plan_comments?id=eq.${id}`, { body: b, updated_at: new Date().toISOString() });
    await audit(actorOf(staff), "plan.comment_edit", `plan_comments:${id}`, {});
    refresh(c.plan_id);
    return { ok: true, message: "已儲存" };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteComment(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    if (!staff.is_admin) return { ok: false, message: "只有管理員可以刪除留言" };
    const c = await loadComment(id);
    await sbDelete(`plan_comments?id=eq.${id}`);
    await audit(actorOf(staff), "plan.comment_delete", `plan_comments:${id}`, { author: c.author_id });
    refresh(c.plan_id);
    return { ok: true, message: "已刪除" };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleDecision(id: string, meetingId?: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const c = await loadComment(id);
    if (!canDecidePlan(await loadPlan(c.plan_id), staff)) throw new Error("只有負責老師、建立者或管理員可以標決議");
    const on = !c.is_decision;
    // 在會議室標成決議：這則留言還沒記會議時，記成這場會議的決議
    const mid = on ? await meetingOf(meetingId, c.plan_id) : null;
    await sbPatch(`plan_comments?id=eq.${id}`, {
      is_decision: on, decided_by: on ? staff.id : null, decided_at: on ? new Date().toISOString() : null,
    });
    if (mid) await sbPatch(`plan_comments?id=eq.${id}&meeting_id=is.null`, { meeting_id: mid });
    await audit(actorOf(staff), on ? "plan.decision_on" : "plan.decision_off", `plan_comments:${id}`, {});
    refresh(c.plan_id);
    return { ok: true, message: on ? "已標為決議" : "已取消決議" };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 待辦 ----------
// 所有老師都能新增待辦、指派給任何老師；被指派的人、建立者、可修改規劃的人能勾完成；刪除限建立者與管理員
export async function addTask(input: { planId: string; title: string; assigneeIds?: string[]; assigneeId?: string; due: string; meetingId?: string }): Promise<Result> {
  try {
    const staff = await requireStaff();
    const plan = await loadPlan(input.planId);
    const meetingId = await meetingOf(input.meetingId, plan.id);
    const title = text(input.title, 300);
    if (!title) return { ok: false, message: "請填寫待辦事項" };
    const t = await sbInsert<{ id: string }>("plan_tasks", {
      plan_id: plan.id, title, assignee_ids: await teachersOk(input.assigneeIds ?? (input.assigneeId ? [input.assigneeId] : [])),
      due_date: isDate(input.due) ? input.due : null, created_by: staff.id, ...(meetingId ? { meeting_id: meetingId } : {}),
    });
    await audit(actorOf(staff), "plan.task_add", `plan_tasks:${t.id}`, { plan: plan.id, assignees: input.assigneeIds ?? [] });
    refresh(plan.id);
    revalidatePath("/admin");
    return { ok: true, message: "已新增待辦" };
  } catch (e) {
    return fail(e);
  }
}

async function loadTask(id: string) {
  if (!isUuid(id)) throw new Error("資料不正確");
  const t = (await sbGet<{ id: string; plan_id: string; assignee_id: string | null; assignee_ids?: string[] | null; created_by: string | null; done_at: string | null }[]>(
    `plan_tasks?id=eq.${id}&select=id,plan_id,assignee_id,assignee_ids,created_by,done_at`,
  ))[0];
  if (!t) throw new Error("找不到這個待辦，可能已被刪除");
  return t;
}

export async function toggleTask(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const t = await loadTask(id);
    const plan = await loadPlan(t.plan_id);
    if (!(taskAssignees(t).includes(staff.id) || t.created_by === staff.id || canEditPlan(plan, staff))) {
      return { ok: false, message: "只有被指派的老師、建立者或規劃負責人可以勾選" };
    }
    const done = !t.done_at;
    await sbPatch(`plan_tasks?id=eq.${id}`, { done_at: done ? new Date().toISOString() : null, done_by: done ? staff.id : null });
    await audit(actorOf(staff), done ? "plan.task_done" : "plan.task_undo", `plan_tasks:${id}`, {});
    refresh(t.plan_id);
    revalidatePath("/admin");
    return { ok: true, message: done ? "已完成" : "已改回未完成" };
  } catch (e) {
    return fail(e);
  }
}

// 改待辦的負責老師（可複選）：建立者、規劃負責人、管理員
export async function setTaskAssignees(id: string, ids: string[]): Promise<Result> {
  try {
    const staff = await requireStaff();
    const t = await loadTask(id);
    const plan = await loadPlan(t.plan_id);
    if (!(t.created_by === staff.id || canEditPlan(plan, staff))) {
      return { ok: false, message: "只有建立者、規劃負責人或管理員可以改負責老師" };
    }
    const list = await teachersOk(ids);
    await sbPatch(`plan_tasks?id=eq.${id}`, { assignee_ids: list });
    await audit(actorOf(staff), "plan.task_assign", `plan_tasks:${id}`, { assignees: list });
    refresh(t.plan_id);
    revalidatePath("/admin");
    return { ok: true, message: "已更新負責老師" };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTask(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const t = await loadTask(id);
    if (!(staff.is_admin || t.created_by === staff.id)) return { ok: false, message: "只有建立者或管理員可以刪除待辦" };
    await sbDelete(`plan_tasks?id=eq.${id}`);
    await audit(actorOf(staff), "plan.task_delete", `plan_tasks:${id}`, {});
    refresh(t.plan_id);
    revalidatePath("/admin");
    return { ok: true, message: "已刪除" };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 點子牆與投票 ----------
// 所有老師都能提點子（可匿名）、投票（每份規劃每人最多 VOTES_PER_PLAN 票）、留意見
// 修改、刪除：提案人或管理員；採用／不採用：規劃負責人、建立者、管理員（採用「主題」會直接填入規劃主題）
export async function addIdea(input: { planId: string; kind: string; title: string; detail: string; anonymous: boolean }): Promise<Result> {
  try {
    const staff = await requireStaff();
    const plan = await loadPlan(input.planId);
    const title = text(input.title, 80);
    if (!title) return { ok: false, message: "請寫下你的點子" };
    const kind = ["theme", "activity", "other"].includes(input.kind) ? input.kind : "other";
    const i = await sbInsert<{ id: string }>("plan_ideas", {
      plan_id: plan.id, kind, title, detail: text(input.detail, 1000) || null, anonymous: !!input.anonymous, author_id: staff.id,
    });
    await audit(actorOf(staff), "plan.idea_add", `plan_ideas:${i.id}`, { plan: plan.id, kind });
    refresh(plan.id);
    return { ok: true, message: "已貼上點子牆" };
  } catch (e) {
    return fail(e);
  }
}

type IdeaRow = { id: string; plan_id: string; author_id: string | null; kind: string; title: string; status: string };
async function loadIdea(id: string) {
  if (!isUuid(id)) throw new Error("資料不正確");
  const i = (await sbGet<IdeaRow[]>(`plan_ideas?id=eq.${id}&select=id,plan_id,author_id,kind,title,status`))[0];
  if (!i) throw new Error("找不到這個點子，可能已被刪除");
  return i;
}

export async function editIdea(input: { id: string; kind: string; title: string; detail: string; anonymous: boolean }): Promise<Result> {
  try {
    const staff = await requireStaff();
    const i = await loadIdea(input.id);
    if (!(staff.is_admin || i.author_id === staff.id)) return { ok: false, message: "只能修改自己提的點子" };
    const title = text(input.title, 80);
    if (!title) return { ok: false, message: "請寫下你的點子" };
    await sbPatch(`plan_ideas?id=eq.${i.id}`, {
      kind: ["theme", "activity", "other"].includes(input.kind) ? input.kind : "other",
      title, detail: text(input.detail, 1000) || null, anonymous: !!input.anonymous, updated_at: new Date().toISOString(),
    });
    await audit(actorOf(staff), "plan.idea_edit", `plan_ideas:${i.id}`, {});
    refresh(i.plan_id);
    return { ok: true, message: "已儲存" };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteIdea(id: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const i = await loadIdea(id);
    if (!(staff.is_admin || i.author_id === staff.id)) return { ok: false, message: "只有提案人或管理員可以刪除" };
    await sbDelete(`plan_ideas?id=eq.${i.id}`);
    await audit(actorOf(staff), "plan.idea_delete", `plan_ideas:${i.id}`, {});
    refresh(i.plan_id);
    return { ok: true, message: "已刪除" };
  } catch (e) {
    return fail(e);
  }
}

// 投票／收回（再按一次收回）
export async function toggleVote(ideaId: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const i = await loadIdea(ideaId);
    if (i.status !== "open") return { ok: false, message: "這個點子已經有結果，不能再投票" };
    const mine = await sbGet<{ idea_id: string }[]>(
      `plan_votes?teacher_id=eq.${staff.id}&select=idea_id,plan_ideas!inner(plan_id)&plan_ideas.plan_id=eq.${i.plan_id}`,
    );
    if (mine.some((v) => v.idea_id === i.id)) {
      await sbDelete(`plan_votes?idea_id=eq.${i.id}&teacher_id=eq.${staff.id}`);
      refresh(i.plan_id);
      return { ok: true, message: "已收回這一票" };
    }
    if (mine.length >= VOTES_PER_PLAN) return { ok: false, message: `每份規劃每人最多 ${VOTES_PER_PLAN} 票，請先收回一票` };
    await sbInsert("plan_votes", { idea_id: i.id, teacher_id: staff.id });
    await audit(actorOf(staff), "plan.idea_vote", `plan_ideas:${i.id}`, {});
    refresh(i.plan_id);
    return { ok: true, message: "已投票" };
  } catch (e) {
    return fail(e);
  }
}

// 採用／不採用／重新開放；採用「主題」時直接填入規劃主題
export async function setIdeaStatus(id: string, status: "open" | "adopted" | "dropped"): Promise<Result> {
  try {
    const staff = await requireStaff();
    const i = await loadIdea(id);
    await mustEdit(i.plan_id, staff);
    if (!["open", "adopted", "dropped"].includes(status)) return { ok: false, message: "狀態不正確" };
    await sbPatch(`plan_ideas?id=eq.${i.id}`, { status, updated_at: new Date().toISOString() });
    // 月份主題的主題分成積木故事屋、樂高動滋動兩個（0039），採用時不直接覆蓋，請老師在各系列填
    const month = (await loadPlan(i.plan_id)).kind === "month";
    if (status === "adopted" && i.kind === "theme" && !month) {
      await sbPatch(`plans?id=eq.${i.plan_id}`, { theme: i.title.slice(0, 80), updated_by: staff.id, updated_at: new Date().toISOString() });
    }
    await audit(actorOf(staff), `plan.idea_${status}`, `plan_ideas:${i.id}`, { theme: status === "adopted" && i.kind === "theme" });
    refresh(i.plan_id);
    return { ok: true, message: status === "adopted" ? (i.kind === "theme" ? (month ? "已採用，請在積木故事屋或樂高動滋動填入主題" : `已採用，主題設為「${i.title}」`) : "已採用") : status === "dropped" ? "已標為不採用" : "已重新開放投票" };
  } catch (e) {
    return fail(e);
  }
}

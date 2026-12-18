"use server";

// 月份主題的兩個系列（積木故事屋、樂高動滋動）：各自的主題，以及一鍵帶入活動報名（migration 0039）
// 做法比照冬夏令營（admin/camps/actions.ts 的 createSignup）：建立的開課一律是草稿，管理員確認後再開放報名
import { revalidatePath } from "next/cache";
import { actorOf, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert, sbPatch } from "@/lib/supabase";
import { MONTH_SERIES, canEditPlan, monthRunTitle, monthThemeText, type PlanSeries } from "@/lib/plans";
import type { Run, Slot } from "@/lib/eventTypes";

type Result = { ok: boolean; message: string };
const fail = (e: unknown): Result => ({ ok: false, message: e instanceof Error ? e.message : "儲存失敗，請再試一次" });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const refresh = (planId: string) => {
  revalidatePath(`/admin/plans/${planId}`);
  revalidatePath("/admin/plans");
  revalidatePath("/admin/meetings/[id]", "page");
  revalidatePath("/admin/events");
};

type PlanRow = { id: string; kind: string; start_date: string | null; owner_id: string | null; owner_ids?: string[] | null; created_by: string | null };
type ItemRow = { id: string; day: string | null; title: string | null; slot_id: string | null };

async function loadMonth(planId: string, section: string) {
  if (!isUuid(planId)) throw new Error("資料不正確");
  const ser = MONTH_SERIES.find((s) => s.section === section);
  if (!ser) throw new Error("系列不正確");
  const plan = (await sbGet<PlanRow[]>(`plans?id=eq.${planId}&select=id,kind,start_date,owner_id,owner_ids,created_by`))[0];
  if (!plan || plan.kind !== "month") throw new Error("找不到這份月份規劃");
  const row = (await sbGet<PlanSeries[]>(`plan_series?plan_id=eq.${planId}&section=eq.${section}&select=*`))[0] ?? null;
  return { plan, ser, row };
}

// 兩個系列的主題寫回 plans.theme（規劃清單、會議 AI、匯出 Word 沿用這一欄）
async function syncPlanTheme(planId: string, staffId: string) {
  const rows = await sbGet<{ section: string; theme: string | null }[]>(`plan_series?plan_id=eq.${planId}&select=section,theme`);
  await sbPatch(`plans?id=eq.${planId}`, { theme: monthThemeText(rows), updated_by: staffId, updated_at: new Date().toISOString() });
}

// ---------- 主題 ----------
export async function saveSeries(input: { planId: string; section: string; theme: string; summary: string }): Promise<Result> {
  try {
    const staff = await requireStaff();
    const { plan, ser } = await loadMonth(input.planId, input.section);
    if (!canEditPlan(plan, staff)) return { ok: false, message: "只有負責老師、建立者或管理員可以修改主題" };
    await sbInsert("plan_series", {
      plan_id: plan.id, section: ser.section, theme: text(input.theme, 80) || null, summary: text(input.summary, 3000) || null,
      updated_by: staff.id, updated_at: new Date().toISOString(),
    }, "plan_id,section");
    await syncPlanTheme(plan.id, staff.id);
    await audit(actorOf(staff), "plan.series_save", `plans:${plan.id}`, { section: ser.section });
    refresh(plan.id);
    return { ok: true, message: "已儲存" };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 場次範本 ----------
// 台灣時間的「時:分」，例：2027-01-16T02:00:00Z → "10:00"
const hm = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(11, 16);
const ymd = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 10);
const at = (day: string, t: string) => new Date(`${day}T${t}:00+08:00`).toISOString();
type Tpl = { label: string; area: string | null; venue: string | null; address: string | null; capacity: number; min_seats: number; waitlist: boolean; start: string; end: string };
const DEFAULT_TPL: Tpl = { label: "玩學院", area: "台中", venue: null, address: null, capacity: 6, min_seats: 3, waitlist: true, start: "10:00", end: "11:10" };
const toTpl = (s: Slot): Tpl => ({
  label: s.label, area: s.area, venue: s.venue, address: s.address, capacity: s.capacity, min_seats: s.min_seats, waitlist: s.waitlist,
  start: s.times[0] ? hm(s.times[0].start) : DEFAULT_TPL.start, end: s.times[0] ? hm(s.times[0].end) : DEFAULT_TPL.end,
});
// 規劃裡這一場的「名稱／場地」對得上的場次就用它（例：彰化場、玩學院），否則用第一個
function pickTpl(slots: Slot[], name: string | null): Tpl {
  const n = (name ?? "").replace(/\s/g, "");
  const hit = n ? slots.find((s) => s.label.replace(/\s/g, "") === n || (s.venue ?? "").replace(/\s/g, "") === n) : undefined;
  const base = hit ?? slots.find((s) => s.times.length) ?? slots[0];
  const t = base ? toTpl(base) : DEFAULT_TPL;
  return { ...t, label: (name ?? "").trim() || t.label };
}
async function insertSlot(runId: string, day: string, tpl: Tpl, sort: number) {
  const times = [{ start: at(day, tpl.start), end: at(day, tpl.end) }];
  return sbInsert<{ id: string }>("activity_slots", {
    run_id: runId, label: tpl.label.slice(0, 60), area: tpl.area, venue: tpl.venue, address: tpl.address, times, first_start: times[0].start,
    capacity: tpl.capacity, min_seats: tpl.min_seats, waitlist: tpl.waitlist, sort,
  });
}
const datedItems = (planId: string, section: string) =>
  sbGet<ItemRow[]>(`plan_items?plan_id=eq.${planId}&section=eq.${section}&day=not.is.null&select=id,day,title,slot_id&order=day,created_at`);

// ---------- 建立報名草稿 ----------
// 開課標題「1月份主題【主題】」、簡介用主題說明；規劃的每一場變成一個場次
// 時間、地點、名額、價格、題目、退費辦法沿用這個系列上一次的開課（2026-12-18 使用者決定：價格沿用，草稿開放前可改）
export async function createSeriesSignup(planId: string, section: string): Promise<Result & { runId?: string }> {
  try {
    const staff = await requireStaff(true);
    const { plan, ser, row } = await loadMonth(planId, section);
    if (row?.run_id) return { ok: false, message: "已經建立報名了，要加場次請按「更新場次」" };
    if (!row?.theme) return { ok: false, message: `請先填好${ser.label}的主題` };
    const items = await datedItems(plan.id, ser.section);
    if (!items.length) return { ok: false, message: `請先在${ser.label}排至少一場（要有日期）` };

    // 找系列、上一次的開課
    const acts = await sbGet<{ id: string; title: string; audience: string }[]>("activities?select=id,title,audience");
    const act = acts.find((a) => a.title.replace(/\s/g, "") === ser.series);
    if (!act) return { ok: false, message: `活動報名裡找不到「${ser.series}」系列` };
    const themes = await sbGet<{ id: string }[]>(`activity_themes?activity_id=eq.${act.id}&select=id&order=sort,created_at`);
    const prev = themes.length
      ? (await sbGet<(Run & { promo_amount?: number })[]>(`activity_runs?theme_id=in.(${themes.map((t) => t.id).join(",")})&select=*&order=created_at.desc&limit=1`))[0]
      : undefined;
    const prevSlots = prev ? await sbGet<Slot[]>(`activity_slots?run_id=eq.${prev.id}&select=*&order=sort,first_start`) : [];
    let themeId = prev?.theme_id ?? themes[0]?.id;
    if (!themeId) {
      const slug = `${ser.section === "story" ? "story" : "lego-move"}-${Math.random().toString(36).slice(2, 7)}`;
      themeId = (await sbInsert<{ id: string }>("activity_themes", { activity_id: act.id, title: ser.series, slug, published: true, created_by: staff.id })).id;
    }
    const family = act.audience === "family";
    const run = await sbInsert<Run>("activity_runs", {
      theme_id: themeId,
      title: monthRunTitle(plan.start_date, row.theme).slice(0, 80),
      intro: row.summary,
      status: "draft",
      who: prev?.who ?? (family ? "family" : "kids"),
      unit: prev?.unit ?? (family ? "group" : "person"),
      pay_mode: prev?.pay_mode ?? "now",
      prices: prev?.prices ?? [{ key: "p1", label: "單人", amount: 0, seats: 1 }],
      questions: prev?.questions ?? [],
      refund_text: prev?.refund_text ?? null,
      reminder_days: prev?.reminder_days ?? 2,
      promo_amount: prev?.promo_amount ?? 0,
      created_by: staff.id,
    });
    let sort = 1;
    for (const it of items) {
      const s = await insertSlot(run.id, it.day!, pickTpl(prevSlots, it.title), sort++);
      await sbPatch(`plan_items?id=eq.${it.id}`, { slot_id: s.id });
    }
    await sbInsert("plan_series", { plan_id: plan.id, section: ser.section, run_id: run.id, updated_by: staff.id, updated_at: new Date().toISOString() }, "plan_id,section");
    await audit(actorOf(staff), "plan.series_signup", `activity_runs:${run.id}`, { plan: plan.id, section: ser.section, slots: items.length, copiedFrom: prev?.id ?? null });
    refresh(plan.id);
    return { ok: true, message: `已建立報名草稿（${items.length} 場），請到活動報名確認後開放報名`, runId: run.id };
  } catch (e) {
    return fail(e);
  }
}

// ---------- 更新場次 ----------
// 規劃新增的場次補進報名；改了日期或名稱的場次跟著改。已經有人報名（含候補）的場次不動。
// 報名裡有、規劃裡沒有的場次不會刪除，只提醒老師到活動報名確認。
// 開課還是草稿時，標題與簡介也跟著主題更新。
export async function syncSeriesSlots(planId: string, section: string): Promise<Result> {
  try {
    const staff = await requireStaff(true);
    const { plan, ser, row } = await loadMonth(planId, section);
    if (!row?.run_id) return { ok: false, message: "還沒建立報名" };
    const run = (await sbGet<Run[]>(`activity_runs?id=eq.${row.run_id}&select=*`))[0];
    if (!run) return { ok: false, message: "找不到這個報名，可能已被刪除" };
    const [items, slots] = await Promise.all([
      datedItems(plan.id, ser.section),
      sbGet<Slot[]>(`activity_slots?run_id=eq.${run.id}&select=*&order=sort,first_start`),
    ]);
    const booked = slots.length
      ? new Set((await sbGet<{ slot_id: string }[]>(
        `activity_bookings?slot_id=in.(${slots.map((s) => s.id).join(",")})&status=not.in.(cancelled,refunded)&select=slot_id`,
      )).map((b) => b.slot_id))
      : new Set<string>();
    let added = 0, changed = 0, kept = 0;
    let sort = Math.max(0, ...slots.map((s) => s.sort)) + 1;
    for (const it of items) {
      const slot = it.slot_id ? slots.find((s) => s.id === it.slot_id) : undefined;
      if (!slot) {
        const s = await insertSlot(run.id, it.day!, pickTpl(slots, it.title), sort++);
        await sbPatch(`plan_items?id=eq.${it.id}`, { slot_id: s.id });
        added++;
        continue;
      }
      const day = slot.first_start ? ymd(slot.first_start) : null;
      const label = (it.title ?? "").trim() || slot.label;
      if (day === it.day && label === slot.label) continue;
      if (booked.has(slot.id)) { kept++; continue; }
      const tpl = toTpl(slot);
      const times = [{ start: at(it.day!, tpl.start), end: at(it.day!, tpl.end) }];
      await sbPatch(`activity_slots?id=eq.${slot.id}`, { label: label.slice(0, 60), times, first_start: times[0].start });
      changed++;
    }
    const linked = new Set(items.map((i) => i.slot_id).filter(Boolean));
    const extra = slots.filter((s) => !linked.has(s.id)).length;
    if (run.status === "draft" && row.theme) {
      await sbPatch(`activity_runs?id=eq.${run.id}`, { title: monthRunTitle(plan.start_date, row.theme).slice(0, 80), intro: row.summary });
    }
    await audit(actorOf(staff), "plan.series_sync", `activity_runs:${run.id}`, { plan: plan.id, section: ser.section, added, changed, kept, extra });
    refresh(plan.id);
    const parts = [
      added ? `新增 ${added} 場` : "", changed ? `更新 ${changed} 場` : "",
      kept ? `${kept} 場已有人報名，沒有更動` : "", extra ? `報名裡有 ${extra} 場不在規劃中，請到活動報名確認` : "",
    ].filter(Boolean);
    return { ok: true, message: parts.length ? parts.join("；") : "場次都是最新的" };
  } catch (e) {
    return fail(e);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { actorOf, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert } from "@/lib/supabase";
import { todayTw } from "@/lib/campTypes";
import type { EvResult } from "../actions";
import type { FollowKind, FollowUp } from "./data";

// 同一張卡的每筆報名都寫同樣的狀態；沒有的先建立
async function save(ids: string[], kind: FollowKind, action: string, change: (old: FollowUp | undefined) => Partial<FollowUp>): Promise<EvResult> {
  const staff = await requireStaff(true);
  if (!ids.length || ids.length > 20 || !ids.every(isUuid) || !["pay", "after"].includes(kind)) return { ok: false, message: "資料不正確" };
  try {
    const old = await sbGet<FollowUp[]>(`activity_followups?kind=eq.${kind}&booking_id=in.(${ids.join(",")})&select=*`);
    for (const id of ids) {
      const patch = change(old.find((f) => f.booking_id === id));
      await sbInsert("activity_followups", { booking_id: id, kind, ...patch, updated_by: staff.id, updated_at: new Date().toISOString() }, "booking_id,kind");
    }
    await audit(actorOf(staff), action, `activity_bookings:${ids[0]}`, { kind, count: ids.length });
    revalidatePath("/admin/events/followups");
    revalidatePath("/admin/events");
    revalidatePath("/admin");
    return { ok: true, message: "已記錄" };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "操作失敗" };
  }
}

export async function markContacted(ids: string[], kind: FollowKind, days: number): Promise<EvResult> {
  const wait = Math.min(Math.max(Math.round(Number(days)) || 3, 1), 60);
  const next = todayTw(new Date(Date.now() + wait * 86400_000));
  return save(ids, kind, "followup.contacted", (f) => ({
    state: "open",
    contact_count: (f?.contact_count ?? 0) + 1,
    contacted_at: new Date().toISOString(),
    next_on: next,
  }));
}

export async function closeFollowup(ids: string[], kind: FollowKind): Promise<EvResult> {
  return save(ids, kind, "followup.closed", () => ({ state: "closed" }));
}

export async function reopenFollowup(ids: string[], kind: FollowKind): Promise<EvResult> {
  return save(ids, kind, "followup.reopened", () => ({ state: "open", next_on: todayTw() }));
}

export async function saveFollowNote(ids: string[], kind: FollowKind, fd: FormData): Promise<void> {
  const note = String(fd.get("note") ?? "").trim().slice(0, 300) || null;
  await save(ids, kind, "followup.note", () => ({ note }));
}

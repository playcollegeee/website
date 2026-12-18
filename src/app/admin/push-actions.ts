"use server";

import { actorOf, requireStaff } from "@/lib/staff";
import { audit, sbFetch } from "@/lib/supabase";
import { sendTestPush } from "@/lib/push";

// 手機推播訂閱（2026-12-18）：老師在自己的手機按「開啟通知」後存下來；關閉時刪除

type SubJson = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
const ok = (s: unknown, max: number) => typeof s === "string" && s.length > 0 && s.length <= max;

export async function savePushSubscription(sub: SubJson, device: string): Promise<{ ok: boolean; error?: string }> {
  const staff = await requireStaff();
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!ok(endpoint, 1000) || !endpoint!.startsWith("https://") || !ok(p256dh, 200) || !ok(auth, 100)) return { ok: false, error: "訂閱資料不正確" };
  // 同一台裝置換老師登入時，訂閱改到目前這位老師名下
  const res = await sbFetch("push_subscriptions?on_conflict=endpoint", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ teacher_id: staff.id, endpoint, p256dh, auth, device: device.slice(0, 60) || null }),
  });
  if (!res.ok) return { ok: false, error: "通知功能還沒啟用，請聯絡管理員" };
  await audit(actorOf(staff), "push.subscribe", `teachers:${staff.id}`, { device });
  return { ok: true };
}

export async function removePushSubscription(endpoint: string): Promise<void> {
  const staff = await requireStaff();
  if (!ok(endpoint, 1000)) return;
  await sbFetch(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&teacher_id=eq.${staff.id}`, { method: "DELETE" }).catch(() => {});
  await audit(actorOf(staff), "push.unsubscribe", `teachers:${staff.id}`);
}

export async function pushTest(): Promise<{ ok: boolean; message: string }> {
  const staff = await requireStaff();
  const n = await sendTestPush(staff.id);
  return n ? { ok: true, message: "已送出測試通知，幾秒內手機會收到。" } : { ok: false, message: "這個帳號還沒有開啟通知的裝置。" };
}

"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { siteUrl } from "@/lib/events";
import { pushText, setWebhook, testWebhook, type LineContact, type LineDraft } from "@/lib/line";
import { refreshDraft } from "@/lib/lineDraft";
import { allow } from "@/lib/rateLimit";
import { actorOf, requireLineHandler, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert, sbPatch } from "@/lib/supabase";

// 官方 LINE 家長訊息（2026-12-23，migration 0040）
// 送出方式（使用者 2026-12-23 決定）：預設「複製」到 LINE 官方帳號 App 貼上（不算則數）；急的時候「直接送出」（push，算 1 則）
export type LineResult = { ok: boolean; message: string };
const NG = (message: string): LineResult => ({ ok: false, message });

async function openDraft(id: string): Promise<{ draft: LineDraft; contact: LineContact } | null> {
  if (!isUuid(id)) return null;
  const draft = (await sbGet<LineDraft[]>(`line_drafts?id=eq.${id}&select=*`))[0];
  if (!draft) return null;
  const contact = (await sbGet<LineContact[]>(`line_contacts?id=eq.${draft.contact_id}&select=*`))[0];
  return contact ? { draft, contact } : null;
}

const cleanText = (t: string) => t.replace(/\r\n/g, "\n").trim().slice(0, 2000);

async function finish(draft: LineDraft, staffId: string, status: "copied" | "sent", text: string, via: "copy" | "push") {
  const now = new Date().toISOString();
  await sbInsert("line_messages", { contact_id: draft.contact_id, direction: "out", kind: "text", body: text, sent_by: staffId, sent_via: via, created_at: now });
  await sbPatch(`line_drafts?id=eq.${draft.id}`, { status, final_text: text, handled_by: staffId, handled_at: now, updated_at: now });
  await sbPatch(`line_contacts?id=eq.${draft.contact_id}`, { last_message_at: now });
}

// 老師已複製草稿，到 LINE App 貼上送出（不算則數）
export async function markCopied(id: string, text: string): Promise<LineResult> {
  const staff = await requireLineHandler();
  const found = await openDraft(id);
  if (!found || !["pending", "failed"].includes(found.draft.status)) return NG("這則草稿已經處理過了，請重新整理");
  const body = cleanText(text);
  if (!body) return NG("回覆內容是空的");
  await finish(found.draft, staff.id, "copied", body, "copy");
  await audit(actorOf(staff), "line.copy", `line_draft:${id}`);
  // 不重新整理頁面：卡片留著顯示「已複製，請到 LINE 貼上」，換頁或重新整理後才移到「已處理」
  return { ok: true, message: `已複製。請到 LINE 官方帳號 App 找「${found.contact.display_name || "這位家長"}」貼上送出。` };
}

// 後台直接送出（push，算 1 則）
export async function sendNow(id: string, text: string): Promise<LineResult> {
  const staff = await requireLineHandler();
  const found = await openDraft(id);
  if (!found || !["pending", "failed"].includes(found.draft.status)) return NG("這則草稿已經處理過了，請重新整理");
  if (!found.contact.following) return NG("這位家長已封鎖官方帳號，送不出去");
  const body = cleanText(text);
  if (!body) return NG("回覆內容是空的");
  try {
    await pushText(found.contact.line_user_id, body, randomUUID());
  } catch (e) {
    return NG(e instanceof Error ? e.message : "送出失敗");
  }
  await finish(found.draft, staff.id, "sent", body, "push");
  await audit(actorOf(staff), "line.push", `line_draft:${id}`);
  return { ok: true, message: "已送出給家長（用掉 1 則）" };
}

// 重新擬稿（例：AI 失敗、或老師在 LINE 上補問之後）
export async function redraft(id: string): Promise<LineResult> {
  const staff = await requireLineHandler();
  const found = await openDraft(id);
  if (!found || !["pending", "failed"].includes(found.draft.status)) return NG("這則草稿已經處理過了，請重新整理");
  if (!(await allow("ai", staff.id))) return NG("AI 使用太頻繁，請稍後再試");
  await refreshDraft(found.contact.id, found.contact.display_name);
  revalidatePath("/admin/line");
  return { ok: true, message: "已重新擬好" };
}

// 不用回覆（例：已在 LINE 上親自回了、只是說謝謝）
export async function dismiss(fd: FormData): Promise<void> {
  const staff = await requireLineHandler();
  const id = String(fd.get("id") ?? "");
  const found = await openDraft(id);
  if (!found || !["pending", "failed", "drafting"].includes(found.draft.status)) return;
  const now = new Date().toISOString();
  await sbPatch(`line_drafts?id=eq.${id}`, { status: "dismissed", handled_by: staff.id, handled_at: now, updated_at: now });
  await audit(actorOf(staff), "line.dismiss", `line_draft:${id}`);
  revalidatePath("/admin/line");
}

// ---------- 設定（管理員） ----------
const webhookUrl = async () => `${siteUrl()}/api/line/webhook`;

export async function connectWebhook(): Promise<LineResult> {
  const staff = await requireStaff(true);
  try {
    const url = await webhookUrl();
    await setWebhook(url);
    const t = await testWebhook();
    await audit(actorOf(staff), "line.webhook", url);
    revalidatePath("/admin/line");
    return t.success ? { ok: true, message: "Webhook 已設定，LINE 測試連線成功 ✅" } : NG(`已設定網址，但測試沒通過：${t.detail}`);
  } catch (e) {
    return NG(e instanceof Error ? e.message : "設定失敗");
  }
}

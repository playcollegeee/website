// 官方 LINE Webhook（2026-12-23，migration 0040）
// LINE 每收到家長訊息就 POST 到這裡。流程：驗證簽章 → 立刻回 200 → 背景存訊息、擬草稿、通知管理員與行政。
// 這裡絕不回覆家長（不使用 reply token），關鍵字自動回應、歡迎訊息、手動聊天都照 LINE 官方帳號後台原本的設定。
import { after, NextResponse } from "next/server";
import { getLineProfile, isKeyword, KEEP_DAYS, lineConfigured, verifyLineSignature, type LineContact } from "@/lib/line";
import { refreshDraft } from "@/lib/lineDraft";
import { notifyTeachers } from "@/lib/push";
import { allow } from "@/lib/rateLimit";
import { sbFetch, sbGet, sbInsert, sbPatch, sbRpc } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type LineEvent = {
  type: string;
  timestamp: number;
  mode?: string;
  webhookEventId?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type: string; userId?: string };
  message?: { id: string; type: string; text?: string };
};

const KINDS = new Set(["text", "sticker", "image", "video", "audio", "file", "location"]);

async function contactOf(userId: string): Promise<LineContact | null> {
  const found = (await sbGet<LineContact[]>(`line_contacts?line_user_id=eq.${userId}&select=*`))[0];
  if (found) return found;
  const profile = await getLineProfile(userId);
  return sbInsert<LineContact>("line_contacts", { line_user_id: userId, display_name: profile?.displayName ?? null }, "line_user_id");
}

async function handle(ev: LineEvent): Promise<{ contactId: string; name: string | null } | null> {
  // 只處理一對一聊天（群組、多人聊天不處理）；standby 模式不是我們負責回應
  const userId = ev.source?.type === "user" ? ev.source.userId : undefined;
  if (!userId || !/^U[0-9a-f]{32}$/.test(userId) || ev.mode === "standby") return null;

  if (ev.type === "unfollow" || ev.type === "follow") {
    const c = await contactOf(userId);
    if (c) await sbPatch(`line_contacts?id=eq.${c.id}`, { following: ev.type === "follow" });
    return null;
  }
  if (ev.type !== "message" || !ev.message) return null;

  const c = await contactOf(userId);
  if (!c) return null;
  const kind = KINDS.has(ev.message.type) ? ev.message.type : "other";
  const body = kind === "text" ? (ev.message.text ?? "").slice(0, 5000) : null;
  const keyword = kind === "text" && isKeyword(body ?? "");
  const at = new Date(ev.timestamp || Date.now()).toISOString();
  // LINE 重送同一則訊息時，line_message_id 重複 → 忽略
  const res = await sbFetch("line_messages?on_conflict=line_message_id", {
    method: "POST",
    headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
    body: JSON.stringify({ contact_id: c.id, direction: "in", kind, body, keyword, line_message_id: String(ev.message.id).slice(0, 40), created_at: at }),
  });
  const inserted = res.ok ? ((await res.json()) as unknown[]).length > 0 : false;
  if (!inserted) return null;
  await sbPatch(`line_contacts?id=eq.${c.id}`, { last_message_at: at, ...(c.following ? {} : { following: true }) });
  // 關鍵字（LINE 已自動回覆）不擬草稿
  if (keyword) return null;
  return { contactId: c.id, name: c.display_name };
}

async function handleEvents(events: LineEvent[]) {
  const toDraft = new Map<string, string | null>();
  for (const ev of events) {
    const r = await handle(ev).catch(() => null);
    if (r) toDraft.set(r.contactId, r.name);
  }
  if (toDraft.size) {
    const reviewers = await sbGet<{ id: string }[]>("teachers?active=eq.true&or=(is_admin.eq.true,is_office.eq.true)&select=id").catch(() => []);
    for (const [contactId, name] of toDraft) {
      // 控制 AI 費用：同一位家長 1 小時最多擬 20 次
      if (!(await allow("lineDraft", contactId))) continue;
      const isNew = await refreshDraft(contactId, name).catch(() => false);
      if (isNew && reviewers.length)
        notifyTeachers(
          reviewers.map((r) => r.id),
          { title: "LINE 家長訊息", body: `${name || "家長"} 傳了訊息，回覆草稿已擬好，請確認後再送出`, url: "/admin/line", tag: `line-${contactId}` },
        );
    }
  }
  // 個資最小保存：每天清一次超過保存天數的訊息（用次數限制表記「今天清過了」）
  if (await allow("linePurge", "daily")) await sbRpc("purge_line_data", { p_days: KEEP_DAYS }).catch(() => undefined);
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!lineConfigured()) return NextResponse.json({ error: "LINE 尚未設定" }, { status: 503 });
  if (!verifyLineSignature(raw, req.headers.get("x-line-signature"))) return NextResponse.json({ error: "簽章不符" }, { status: 401 });
  let events: LineEvent[] = [];
  try {
    events = ((JSON.parse(raw) as { events?: LineEvent[] }).events ?? []).slice(0, 50);
  } catch {
    return NextResponse.json({ error: "格式錯誤" }, { status: 400 });
  }
  // LINE 的「驗證 Webhook」會送空的 events，直接回 200
  if (events.length) after(() => handleEvents(events).catch(() => undefined));
  return NextResponse.json({ ok: true });
}

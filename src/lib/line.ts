// 官方 LINE（@936oxxna）Messaging API（2026-12-23，migration 0040）
// - 金鑰只放在 Vercel 環境變數：LINE_CHANNEL_SECRET（驗證 Webhook 簽章）、LINE_CHANNEL_ACCESS_TOKEN（呼叫 LINE API）
// - 本系統只「收訊息、擬草稿」，送出一定要老師在後台按；不會自動回覆家長
// - 則數：老師確認後才送，用的是 push（主動推播），每則算 1 則、和群發共用每月免費額度；
//   複製到 LINE 官方帳號 App 貼上送出則完全不算則數
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const API = process.env.LINE_API_BASE_URL || "https://api.line.me"; // LINE_API_BASE_URL 只在本機測試時用

export const lineSecret = () => process.env.LINE_CHANNEL_SECRET?.trim() || "";
const lineToken = () => process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() || "";
export const lineConfigured = () => !!lineSecret() && !!lineToken();

// Webhook 簽章：用 channel secret 對「原始內容」做 HMAC-SHA256，Base64 後和 x-line-signature 比對
export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const secret = lineSecret();
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function lineFetch(path: string, init: RequestInit = {}) {
  const token = lineToken();
  if (!token) throw new Error("還沒設定 LINE 金鑰（Vercel 環境變數 LINE_CHANNEL_ACCESS_TOKEN）");
  return fetch(`${API}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

async function lineError(res: Response): Promise<string> {
  let msg = "";
  try {
    const j = (await res.json()) as { message?: string };
    msg = j.message ?? "";
  } catch {}
  if (res.status === 401) return "LINE 金鑰無效，請到 LINE Developers 重新發行 Channel access token 並更新 Vercel";
  if (res.status === 429 && /monthly limit/i.test(msg)) return "本月免費訊息則數已用完，請改用「複製」到 LINE App 貼上送出";
  if (res.status === 429) return "LINE 忙碌中，請稍後再試";
  return `LINE 回應錯誤（${res.status}）${msg ? `：${msg.slice(0, 120)}` : ""}`;
}

// 取得 LINE 暱稱（不計則數）；拿不到就回 null
export async function getLineProfile(userId: string): Promise<{ displayName: string } | null> {
  if (!/^U[0-9a-f]{32}$/.test(userId)) return null;
  const res = await lineFetch(`/v2/bot/profile/${userId}`).catch(() => null);
  if (!res?.ok) return null;
  const j = (await res.json()) as { displayName?: string };
  return j.displayName ? { displayName: j.displayName.slice(0, 100) } : null;
}

// 後台直接送出（push，算 1 則）。retryKey 避免網路重試時重複送出
export async function pushText(userId: string, text: string, retryKey = randomUUID()): Promise<void> {
  const res = await lineFetch("/v2/bot/message/push", {
    method: "POST",
    headers: { "X-Line-Retry-Key": retryKey },
    body: JSON.stringify({ to: userId, messages: [{ type: "text", text: text.slice(0, 5000) }] }),
  });
  // 409：同一個 retryKey 已送過（等於成功）
  if (!res.ok && res.status !== 409) throw new Error(await lineError(res));
}

// 本月額度與已用則數（不計則數）
export async function getQuota(): Promise<{ limit: number | null; used: number } | null> {
  if (!lineToken()) return null;
  const [q, c] = await Promise.all([
    lineFetch("/v2/bot/message/quota").catch(() => null),
    lineFetch("/v2/bot/message/quota/consumption").catch(() => null),
  ]);
  if (!q?.ok || !c?.ok) return null;
  const qj = (await q.json()) as { type?: string; value?: number };
  const cj = (await c.json()) as { totalUsage?: number };
  return { limit: qj.type === "limited" ? (qj.value ?? null) : null, used: cj.totalUsage ?? 0 };
}

// Webhook 網址設定與測試
export async function getWebhook(): Promise<{ endpoint: string; active: boolean } | null> {
  const res = await lineFetch("/v2/bot/channel/webhook/endpoint").catch(() => null);
  if (!res?.ok) return null;
  const j = (await res.json()) as { endpoint?: string; active?: boolean };
  return { endpoint: j.endpoint ?? "", active: !!j.active };
}
export async function setWebhook(endpoint: string): Promise<void> {
  const res = await lineFetch("/v2/bot/channel/webhook/endpoint", { method: "PUT", body: JSON.stringify({ endpoint }) });
  if (!res.ok) throw new Error(await lineError(res));
}
export async function testWebhook(): Promise<{ success: boolean; detail: string }> {
  const res = await lineFetch("/v2/bot/channel/webhook/test", { method: "POST", body: "{}" });
  if (!res.ok) throw new Error(await lineError(res));
  const j = (await res.json()) as { success?: boolean; statusCode?: number; reason?: string; detail?: string };
  return { success: !!j.success, detail: j.success ? "OK" : `${j.statusCode ?? ""} ${j.reason ?? ""} ${j.detail ?? ""}`.trim() };
}

// ---------- 資料 ----------
export type LineContact = { id: string; line_user_id: string; display_name: string | null; following: boolean; last_message_at: string | null };
export type LineMessage = {
  id: string;
  contact_id: string;
  direction: "in" | "out";
  kind: string;
  body: string | null;
  keyword: boolean;
  sent_by: string | null;
  sent_via: "copy" | "push" | null;
  created_at: string;
};
export type LineDraft = {
  id: string;
  contact_id: string;
  status: "drafting" | "pending" | "copied" | "sent" | "dismissed" | "failed";
  draft: string | null;
  final_text: string | null;
  topic: string | null;
  needs_teacher: boolean;
  teacher_note: string | null;
  error: string | null;
  last_in_at: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  updated_at: string;
};

export const KEEP_DAYS = 90; // 個資保存天數（和 purge_line_data 預設一致）

// 官方 LINE 後台的關鍵字自動回應（要「完全相同」才觸發；見專案文件「玩學院官方LINE_決策紀錄」）
// 家長打的訊息完全等於這些字時，LINE 已經自動回覆，就不再擬草稿。關鍵字有增減時同步改這裡。
export const LINE_KEYWORDS = [
  "冬令營", "價格", "費用", "3D造物", "工作坊", "12/20", "報名", "試聽", "上課時間", "常態課程",
  "地址", "電話", "聯絡我們", "退費", "課程",
];
export const isKeyword = (text: string) => LINE_KEYWORDS.includes(text.trim().replace(/\s+/g, ""));

const KIND_LABEL: Record<string, string> = {
  sticker: "（貼圖）", image: "（照片）", video: "（影片）", audio: "（語音）", file: "（檔案）", location: "（位置）", other: "（其他訊息）",
};
export const messageText = (m: Pick<LineMessage, "kind" | "body">) => (m.kind === "text" ? (m.body ?? "") : (KIND_LABEL[m.kind] ?? "（其他訊息）"));

// 後台手機推播通知（Web Push，2026-12-18）
// - VAPID 金鑰由 Supabase service key 推導（和登入 cookie 的簽章金鑰同一做法），不需要另外設定環境變數；
//   換掉 service key 時金鑰會跟著變，老師的手機下次打開後台會自動重新訂閱
// - 訂閱存在 push_subscriptions（migration 0038）；表還不存在時一律略過，不影響原本功能
// - 發送放在 after()：回應先回給操作的人，通知在背景送出，失敗也不影響操作
import { createECDH, createHash } from "node:crypto";
import { after } from "next/server";
import { sendNotification } from "web-push";
import { sbFetch, sbGet } from "./supabase";

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let keys: { publicKey: string; privateKey: string } | null | undefined;
export function vapidKeys() {
  if (keys !== undefined) return keys;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!secret) return (keys = null);
  const priv = createHash("sha256").update(`playcollegeee:vapid:${secret}`).digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(priv);
  keys = { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(priv) };
  return keys;
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };
type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

async function sendNow(teacherIds: string[], msg: PushMessage) {
  const k = vapidKeys();
  const ids = [...new Set(teacherIds)].filter(Boolean);
  if (!k || !ids.length) return;
  const subs = await sbGet<Sub[]>(`push_subscriptions?teacher_id=in.(${ids.join(",")})&select=id,endpoint,p256dh,auth`).catch(() => [] as Sub[]);
  if (!subs.length) return;
  const payload = JSON.stringify({ ...msg, url: msg.url.startsWith("/") ? msg.url : "/admin" });
  const sent: string[] = [];
  const gone: string[] = [];
  await Promise.all(
    subs.map((s) =>
      sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          vapidDetails: { subject: "mailto:playcollegeee@gmail.com", ...k },
          TTL: 60 * 60 * 24,
          urgency: "normal",
          timeout: 8000,
        })
        .then(() => sent.push(s.id))
        .catch((e: { statusCode?: number }) => {
          // 404／410：手機取消訂閱或 App 被刪掉；403：金鑰換過（舊訂閱不能再用）
          if (e?.statusCode === 404 || e?.statusCode === 410 || e?.statusCode === 403) gone.push(s.id);
        }),
    ),
  );
  if (gone.length) await sbFetch(`push_subscriptions?id=in.(${gone.join(",")})`, { method: "DELETE" }).catch(() => {});
  if (sent.length)
    await sbFetch(`push_subscriptions?id=in.(${sent.join(",")})`, { method: "PATCH", body: JSON.stringify({ last_sent_at: new Date().toISOString() }) }).catch(() => {});
}

// 在 server action 裡呼叫：回應送出後才在背景發通知
export function notifyTeachers(teacherIds: string[], msg: PushMessage) {
  after(() => sendNow(teacherIds, msg).catch(() => {}));
}

// 通知在職的管理員與行政（例：新的活動報名）：查名單也放在背景，不拖慢家長送出報名
export function notifyManagers(msg: PushMessage) {
  after(async () => {
    const rows = await sbGet<{ id: string }[]>("teachers?active=eq.true&or=(is_admin.eq.true,is_office.eq.true)&select=id").catch(() => []);
    await sendNow(rows.map((r) => r.id), msg).catch(() => {});
  });
}

// 測試通知要等結果，讓畫面能顯示成功與否
export async function sendTestPush(teacherId: string): Promise<number> {
  const before = await sbGet<{ id: string }[]>(`push_subscriptions?teacher_id=eq.${teacherId}&select=id`).catch(() => []);
  await sendNow([teacherId], { title: "玩學院後台", body: "測試通知：之後報帳有進度、排到新課程時會這樣通知你 🔔", url: "/admin/account", tag: "test" });
  return before.length;
}

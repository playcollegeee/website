import { META_PIXEL_ID } from "@/lib/metaPixel";
import { clientIp } from "@/lib/rateLimit";
import { sbDelete, sbGet, sbInsert } from "@/lib/supabase";

// Meta 轉換 API（Conversions API）：後台「確認收款」時送「購買」事件（2026-12-26）
// 金鑰 META_CAPI_TOKEN 由使用者自己貼到 Vercel；沒設定就什麼都不做
// 只送：報名編號（事件編號）、金額、瀏覽器編號 _fbp／_fbc、IP、瀏覽器資訊；不送姓名、電話、Email、孩子資料
const GRAPH = "https://graph.facebook.com/v25.0";
const KEEP_DAYS = 30; // 沒有收款的暫存資料保留天數

type Signal = { code: string; fbp: string | null; fbc: string | null; ip: string | null; user_agent: string | null; page_url: string | null };

const cut = (v: unknown, max: number) => (typeof v === "string" && v ? v.trim().slice(0, max) : null);

// 報名送出時：暫存這次報名（可能一次多梯）的瀏覽器編號；失敗不影響報名
export async function saveMetaSignals(codes: string[], meta: unknown, h: Headers): Promise<void> {
  if (!META_PIXEL_ID || codes.length === 0) return;
  const m = (meta ?? {}) as Record<string, unknown>;
  const fbp = cut(m.fbp, 200);
  const fbc = cut(m.fbc, 300);
  if (!fbp && !fbc) return; // 沒有瀏覽器編號（沒載入像素或被擋）就配不回廣告，不必存
  const ip = clientIp(h);
  let page: string | null = null;
  try {
    const u = new URL(h.get("referer") ?? "");
    page = `${u.origin}${u.pathname}`.slice(0, 300);
  } catch {}
  const rows = codes.map((code) => ({ code, fbp, fbc, ip: ip === "unknown" ? null : ip.slice(0, 64), user_agent: cut(h.get("user-agent"), 400), page_url: page }));
  await sbInsert("meta_signals", rows, "code").catch(() => undefined);
}

// 確認收款時：送「購買」給 Meta，送完刪掉暫存；順便清掉過期的暫存
export async function sendMetaPurchase(code: string, amount: number): Promise<void> {
  const token = process.env.META_CAPI_TOKEN;
  if (!META_PIXEL_ID || !token) return;
  try {
    const old = new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString();
    await sbDelete(`meta_signals?created_at=lt.${old}`).catch(() => undefined);
    const s = (await sbGet<Signal[]>(`meta_signals?code=eq.${encodeURIComponent(code)}&select=*`))[0];
    if (!s) return; // 不是從有像素的瀏覽器報名的（例如後台代報名），Meta 配不回，不送
    const user_data: Record<string, string> = {};
    if (s.fbp) user_data.fbp = s.fbp;
    if (s.fbc) user_data.fbc = s.fbc;
    if (s.ip) user_data.client_ip_address = s.ip;
    if (s.user_agent) user_data.client_user_agent = s.user_agent;
    if (!user_data.client_user_agent) return; // 網站事件一定要有瀏覽器資訊
    const event = {
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
      event_id: `purchase-${code}`,
      action_source: "website",
      ...(s.page_url ? { event_source_url: s.page_url } : {}),
      user_data,
      custom_data: { currency: "TWD", value: Math.max(0, Number(amount) || 0), content_category: "活動報名" },
    };
    const res = await fetch(`${GRAPH}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event] }),
    });
    if (res.ok) await sbDelete(`meta_signals?code=eq.${encodeURIComponent(code)}`).catch(() => undefined);
    else console.error("Meta 購買事件送出失敗", res.status, (await res.text().catch(() => "")).slice(0, 300));
  } catch (e) {
    console.error("Meta 購買事件送出失敗", e);
  }
}

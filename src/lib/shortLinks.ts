// 縮網址（migration 0031）：https://playcollegeee.com/s/代碼
// 每次開課自動有一個代碼（資料庫觸發器產生）；冬夏令營梯次也是一次開課，轉址時會帶到營隊報名頁。只能在伺服器使用。
import { sbGet, sbInsert } from "./supabase";
import { siteUrl } from "./events";

export type ShortLink = { code: string; run_id: string | null; target: string | null; clicks: number; last_click_at: string | null };

export const SHORT_PREFIX = "/s/";
export const shortUrl = (code: string) => `${siteUrl()}${SHORT_PREFIX}${code}`;
// 顯示用：不帶 https://，印在海報上比較短
export const shortUrlText = (code: string) => shortUrl(code).replace(/^https?:\/\//, "");

const CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
function randomCode(len = 4): string {
  const a = crypto.getRandomValues(new Uint8Array(len));
  return [...a].map((x) => CHARS[x % CHARS.length]).join("");
}

// 一次查多個開課的縮網址；沒有的（例如觸發器還沒建好前開的課）就補建
export async function shortLinksForRuns(runIds: string[]): Promise<Map<string, ShortLink>> {
  const out = new Map<string, ShortLink>();
  if (runIds.length === 0) return out;
  const rows = await sbGet<ShortLink[]>(`short_links?run_id=in.(${runIds.join(",")})&select=*`).catch(() => null);
  if (!rows) return out; // 資料表還沒建（migration 0031 未執行）
  for (const r of rows) if (r.run_id) out.set(r.run_id, r);
  for (const id of runIds) {
    if (out.has(id)) continue;
    for (let i = 0; i < 5; i++) {
      const row = await sbInsert<ShortLink>("short_links", { code: randomCode(i < 3 ? 4 : 5), run_id: id }).catch(() => null);
      if (row) {
        out.set(id, row);
        break;
      }
    }
  }
  return out;
}

// 不是開課的站內頁面（例：冬夏令營一季的頁面 /camp/2027-winter，總海報用）：找不到就建一個
export async function shortLinkForTarget(target: string): Promise<ShortLink | undefined> {
  if (!/^\/[a-z0-9][a-z0-9/_-]{0,120}$/i.test(target)) return undefined;
  const rows = await sbGet<ShortLink[]>(`short_links?target=eq.${encodeURIComponent(target)}&run_id=is.null&select=*&limit=1`).catch(() => null);
  if (!rows) return undefined;
  if (rows[0]) return rows[0];
  for (let i = 0; i < 5; i++) {
    const row = await sbInsert<ShortLink>("short_links", { code: randomCode(i < 3 ? 4 : 5), target }).catch(() => null);
    if (row) return row;
  }
  return undefined;
}

export async function getShortLink(code: string): Promise<ShortLink | null> {
  if (!/^[a-z0-9-]{3,40}$/.test(code)) return null;
  const rows = await sbGet<ShortLink[]>(`short_links?code=eq.${code}&select=*`).catch(() => []);
  return rows[0] ?? null;
}

// 縮網址要轉去哪裡：冬夏令營梯次 → 營隊報名頁；其他開課 → 報名頁
export async function resolveShortLink(l: ShortLink): Promise<string> {
  if (!l.run_id) return l.target || "/workshops";
  const camp = await sbGet<{ id: string }[]>(`camp_programs?run_id=eq.${l.run_id}&published=eq.true&select=id&limit=1`).catch(() => []);
  return camp[0] ? `/camp/signup/${camp[0].id}` : `/signup/${l.run_id}`;
}

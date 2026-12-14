import { NextResponse } from "next/server";
import { sbGet, supabaseConfig, isUuid } from "@/lib/supabase";
import { TOO_MANY, allow, clientIp } from "@/lib/rateLimit";
import { normPromo, PROMO_RE, type PromoCode, type PromoPreview } from "@/lib/promo";

// 報名表按「套用」時檢查優惠碼（2026-12-14）；真正折抵在送出報名時由資料庫函式 book_activity 再算一次
export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "資料格式錯誤" }, { status: 400 });
  }
  if (!supabaseConfig()) return NextResponse.json({ error: "目前無法使用優惠碼" }, { status: 503 });
  if (!(await allow("promo", clientIp(req.headers)))) return NextResponse.json({ error: TOO_MANY }, { status: 429 });
  const code = normPromo(b.code);
  // 這次報名的開課（主要的＋一起勾的其他梯次），各自回傳折抵金額
  const runIds = [b.runId, ...(Array.isArray(b.runIds) ? b.runIds.slice(0, 8) : [])].filter((x): x is string => isUuid(x));
  if (!PROMO_RE.test(code)) return NextResponse.json({ error: "找不到這組優惠碼，請確認大小寫以外的每個字" }, { status: 400 });
  if (runIds.length === 0) return NextResponse.json({ error: "資料不正確" }, { status: 400 });

  const p = (await sbGet<PromoCode[]>(`promo_codes?code=eq.${code}&select=*`).catch(() => []))[0];
  if (!p || !p.active) return NextResponse.json({ error: "找不到這組優惠碼，請確認後再試" }, { status: 400 });
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
  if (p.starts_on && today < p.starts_on) return NextResponse.json({ error: "這組優惠碼還沒開始" }, { status: 400 });
  if (p.ends_on && today > p.ends_on) return NextResponse.json({ error: "這組優惠碼已經過期" }, { status: 400 });
  if (p.max_uses) {
    const used = await sbGet<{ token: string }[]>(`activity_bookings?promo_code_id=eq.${p.id}&status=not.in.(cancelled,refunded)&select=token`).catch(() => []);
    if (new Set(used.map((x) => x.token)).size >= p.max_uses) return NextResponse.json({ error: "這組優惠碼已經用完了" }, { status: 400 });
  }
  const runs = await sbGet<{ id: string; promo_amount: number | null }[]>(`activity_runs?id=in.(${[...new Set(runIds)].join(",")})&status=eq.open&select=id,promo_amount`).catch(() => []);
  const amounts: Record<string, number> = Object.fromEntries(runs.map((r) => [r.id, Math.max(0, r.promo_amount ?? 0)]));
  const out: PromoPreview = { code: p.code, stackable: p.stackable, amounts };
  return NextResponse.json({ ok: true, promo: out });
}

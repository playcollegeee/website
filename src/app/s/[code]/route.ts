import { after, NextResponse, type NextRequest } from "next/server";
import { sbRpc } from "@/lib/supabase";
import { getShortLink, resolveShortLink } from "@/lib/shortLinks";

export const dynamic = "force-dynamic";

// 縮網址轉址：/s/代碼 → 報名頁（暫時轉址 307，之後換目的地也不會被瀏覽器記住舊的）
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const link = await getShortLink(code.toLowerCase());
  const base = req.nextUrl.clone();
  base.search = "";
  if (!link) {
    base.pathname = "/workshops";
    return NextResponse.redirect(base, 307);
  }
  base.pathname = await resolveShortLink(link);
  // 掃描次數在回應送出後才記，家長不用多等
  after(() => sbRpc("short_link_hit", { p_code: link.code }).catch(() => undefined));
  const res = NextResponse.redirect(base, 307);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

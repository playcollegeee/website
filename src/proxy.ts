import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, verifyToken } from "@/lib/session";
import { isSpamHomeQuery } from "@/lib/spamUrl";

const GONE_HTML = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>頁面已移除｜玩學院</title></head><body style="font-family:sans-serif;padding:2rem;line-height:1.8"><h1>這個頁面已經移除</h1><p><a href="/">回到玩學院首頁</a></p></body></html>`;

// 後台與讀卡站的第一道閘門：沒登入就導向登入頁。
// 頁面與動作裡會再用 requireStaff() 檢查一次，並確認老師帳號仍在使用中。
export async function proxy(req: NextRequest) {
  // 首頁：只擋舊網站被入侵留下的假商品網址，其他一律照常顯示
  if (req.nextUrl.pathname === "/") {
    if (!isSpamHomeQuery(req.nextUrl.search)) return NextResponse.next();
    return new NextResponse(GONE_HTML, {
      status: 410,
      headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600" },
    });
  }
  const ok = await verifyToken(req.cookies.get(STAFF_COOKIE)?.value);
  if (!ok) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  // 舊的白板網址（2026-11-12 白板併入會議室）
  const old = req.nextUrl.pathname.match(/^\/admin\/meetings\/([0-9a-f-]{36})\/board\/?$/i);
  if (old) {
    const url = req.nextUrl.clone();
    url.pathname = `/admin/meetings/${old[1]}`;
    return NextResponse.redirect(url, 308);
  }
  const res = NextResponse.next();
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export const config = { matcher: ["/", "/admin", "/admin/:path*"] };

import QRCode from "qrcode";
import { getStaff } from "@/lib/staff";
import { getShortLink, shortUrl } from "@/lib/shortLinks";

export const dynamic = "force-dynamic";

// 後台：縮網址的 QR 碼圖片（做海報用）
// /admin/qr?code=代碼&format=png|svg&download=檔名（沒有 download 就直接顯示）
export async function GET(req: Request) {
  const staff = await getStaff();
  if (!staff?.is_admin) return new Response("需要管理員登入", { status: 403 });
  const u = new URL(req.url);
  const code = (u.searchParams.get("code") ?? "").toLowerCase();
  const format = u.searchParams.get("format") === "svg" ? "svg" : "png";
  const name = (u.searchParams.get("download") ?? "").replace(/[\\/:*?"<>|\r\n]/g, "").slice(0, 60);
  const link = await getShortLink(code);
  if (!link) return new Response("找不到這個縮網址", { status: 404 });

  // 容錯等級 M：海報印小一點、有點髒也掃得到；白邊 2 格
  const opts = { errorCorrectionLevel: "M" as const, margin: 2, color: { dark: "#000000", light: "#ffffff" } };
  const url = shortUrl(link.code);
  const headers: Record<string, string> = { "Cache-Control": "private, max-age=3600" };
  if (name) headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(`QR-${name}.${format}`)}`;

  if (format === "svg") {
    const svg = await QRCode.toString(url, { ...opts, type: "svg" });
    return new Response(svg, { headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" } });
  }
  // PNG 1200px：A4 海報印 6～8 公分仍然清楚
  const png = await QRCode.toBuffer(url, { ...opts, type: "png", width: 1200 });
  return new Response(new Uint8Array(png), { headers: { ...headers, "Content-Type": "image/png" } });
}

import { getCurrentSeason } from "@/lib/camps";
import { OG_SIZE, posterOg } from "@/lib/ogPoster";

// 冬夏令營頁的分享預覽圖：這一季的總海報 → 首屏照片 → LOGO
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "玩學院冬夏令營海報";

export default async function Image() {
  const s = await getCurrentSeason().catch(() => null);
  return posterOg(s ? s.poster?.url || s.cover_url : null);
}

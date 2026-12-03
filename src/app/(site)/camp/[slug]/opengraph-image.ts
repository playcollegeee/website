import { getSeasonBySlug } from "@/lib/camps";
import { OG_SIZE, posterOg } from "@/lib/ogPoster";

// 指定一季營隊頁的分享預覽圖：總海報 → 首屏照片 → LOGO（草稿不露出海報）
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "玩學院冬夏令營海報";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await getSeasonBySlug(slug).catch(() => null);
  const ok = s && s.status === "published";
  return posterOg(ok ? s.poster?.url || s.cover_url : null);
}

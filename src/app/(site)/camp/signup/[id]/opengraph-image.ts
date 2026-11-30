import { getProgramSignup } from "@/lib/camps";
import { OG_SIZE, posterOg } from "@/lib/ogPoster";

// 營隊報名頁的分享預覽圖：這一梯的海報（開課封面）→ 營隊封面
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "玩學院營隊海報";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await getProgramSignup(id).catch(() => null);
  const ok = d && d.season.status === "published";
  const cover = ok ? d.bundle.program.poster?.url || (d.bundle.run && d.bundle.run.status !== "draft" ? d.bundle.run.cover_url : null) || d.bundle.program.cover_url : null;
  return posterOg(cover);
}

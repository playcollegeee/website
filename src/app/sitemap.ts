import type { MetadataRoute } from "next";
import { getCurrentSeason, loadPrograms, toCard } from "@/lib/camps";
import { getGalleryThemes, getOpenRuns } from "@/lib/events";
import { sbGet } from "@/lib/supabase";

// 網站地圖：固定頁面＋工作坊主題頁＋報名中的活動報名頁（營隊的開課走營隊報名頁，不重複列）；冬夏令營要有公開的一季才列（準備中的空頁不給搜尋引擎），連同開放報名的營隊報名頁
const base = "https://playcollegeee.com";
const paths = ["", "/courses", "/courses/lego", "/courses/3d", "/courses/art", "/workshops", "/workshops/all", "/schools", "/about", "/contact", "/enroll", "/faq", "/privacy"];

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const out: MetadataRoute.Sitemap = paths.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly", priority: p === "" ? 1 : 0.7 }));
  const season = await getCurrentSeason().catch(() => null);
  if (season) {
    out.push({ url: `${base}/camp`, changeFrequency: "weekly", priority: 0.8 });
    // 營隊報名頁（2026-12-15 SEO）：這一季開放報名的營隊各一頁
    const bundles = await loadPrograms(season.id, true).catch(() => []);
    for (const c of bundles.map((b, i) => toCard(b, i))) {
      if (c.signup_href) out.push({ url: `${base}${c.signup_href}`, changeFrequency: "daily", priority: 0.8 });
    }
  }
  const themes = await getGalleryThemes().then((r) => r.themes.filter((t) => !t.id.startsWith("builtin-"))).catch(() => []);
  for (const t of themes) out.push({ url: `${base}/workshops/${t.slug}`, changeFrequency: "monthly", priority: 0.5 });
  const [runs, campRuns] = await Promise.all([
    getOpenRuns().catch(() => []),
    sbGet<{ run_id: string | null }[]>("camp_programs?select=run_id").catch(() => []),
  ]);
  const inCamp = new Set(campRuns.map((r) => r.run_id));
  for (const b of runs) {
    if (!inCamp.has(b.run.id)) out.push({ url: `${base}/signup/${b.run.id}`, changeFrequency: "daily", priority: 0.8 });
  }
  return out;
}

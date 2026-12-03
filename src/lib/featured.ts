// 主打入門主題（2026-12-03 使用者要求：體驗工作坊在官網獨立露出，帶人去報後續的正式工作坊）
// 存在 site_settings（key = featured_theme → { themeId }），全站同時只有一個；後台「活動主題」切換
// 讀取比照 siteFlags：fetch 加 tag 快取，存檔時 updateTag(SITE_FLAGS_TAG)
import { authHeaders, isUuid, sbGet, supabaseConfig } from "./supabase";
import { SITE_FLAGS_TAG } from "./siteFlags";
import type { Theme } from "./eventTypes";

export const FEATURED_KEY = "featured_theme";

export async function getFeaturedThemeId(): Promise<string | null> {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/site_settings?key=eq.${FEATURED_KEY}&select=value`, {
      headers: authHeaders(cfg.key),
      next: { tags: [SITE_FLAGS_TAG], revalidate: 3600 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { value: { themeId?: string | null } }[];
    const id = rows[0]?.value?.themeId;
    return id && isUuid(id) ? id : null;
  } catch {
    return null;
  }
}

// 官網用：主打主題（要是顯示中的主題才算）
export async function getFeaturedTheme(): Promise<Theme | null> {
  const id = await getFeaturedThemeId();
  if (!id) return null;
  const rows = await sbGet<Theme[]>(`activity_themes?id=eq.${id}&published=eq.true&select=*`).catch(() => [] as Theme[]);
  return rows[0] ?? null;
}

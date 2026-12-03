import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";
import type { Theme, ThemePhoto } from "@/lib/events";
import type { Activity } from "@/lib/activityTypes";
import ThemeEditor from "./ThemeEditor";
import { FEATURED_KEY } from "@/lib/featured";

export const metadata = { title: "活動主題" };

// 後台：主題（每次開課的共用介紹與照片）。2026-12-02 起每個主題選一個系列，依系列分組
export default async function ThemesPage() {
  await requireStaff(true);
  const [themes, photos, activities, feat] = await Promise.all([
    sbGet<Theme[]>("activity_themes?select=*&order=sort,created_at"),
    sbGet<ThemePhoto[]>("activity_theme_photos?select=*&order=sort,created_at"),
    sbGet<Activity[]>("activities?select=id,title,published&order=sort,created_at").catch(() => [] as Activity[]),
    sbGet<{ value: { themeId?: string | null } }[]>(`site_settings?key=eq.${FEATURED_KEY}&select=value`).catch(() => []),
  ]);
  const featuredId = feat[0]?.value?.themeId ?? null;
  const featured = themes.find((t) => t.id === featuredId);
  const acts = activities.map((a) => ({ id: a.id, title: a.published ? a.title : `${a.title}（未顯示）` }));
  const ids = new Set(activities.map((a) => a.id));
  const groups = [
    ...activities.map((a) => ({ key: a.id, title: a.title, list: themes.filter((t) => t.activity_id === a.id) })),
    { key: "none", title: "不屬於任何系列", list: themes.filter((t) => !t.activity_id || !ids.has(t.activity_id)) },
  ].filter((g) => g.list.length > 0);
  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head">
        <h1>活動主題</h1>
        <div className="adm-actions">
          <Link className="btn btn-sm" href="/admin/activities">管理系列</Link>
          <Link className="btn btn-sm" href="/workshops/all" target="_blank">看官網工作坊總覽 ↗</Link>
        </div>
      </div>
      <p className="hint">
        每個主題（例如飆速遙控計畫、萬聖節積木派對）有自己的介紹與照片，可以重複開課。每個主題選一個系列：開課報名時會顯示在官網那個系列的卡片上；勾「列在官網工作坊總覽」就會出現在總覽的系列分區。冬夏令營的主題不選系列、不列在總覽。
      </p>
      <p className={`ev-feat-now ${featured ? "on" : ""}`} role="status">
        {featured ? (
          <>★ 目前的主打入門：<strong>{featured.title}</strong>（官網「活動系列」最前面的大卡片；系列卡顯示「入門 → 進階」）</>
        ) : (
          <>目前沒有主打入門。在要主打的主題按「★ 設為主打入門」，官網「活動系列」最前面會多一張大卡片。</>
        )}
      </p>
      <h2 className="ph-h">新增主題</h2>
      <ThemeEditor key="new" activities={acts} photos={[]} />
      {groups.map((g) => (
        <section key={g.key}>
          <h2 className="ph-h">{g.title}（{g.list.length}）</h2>
          {g.list.map((t) => (
            <ThemeEditor key={`${t.id}-${t.cover_url}-${t.flow_url}`} theme={t} featured={t.id === featuredId} hasFeatured={!!featured} activities={acts} photos={photos.filter((p) => p.theme_id === t.id)} />
          ))}
        </section>
      ))}
    </>
  );
}

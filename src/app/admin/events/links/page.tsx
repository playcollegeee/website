import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";
import { fmtTimes, RUN_STATUS_LABEL, runTitle, type Run, type Slot, type Theme } from "@/lib/events";
import { shortLinkForTarget, shortLinksForRuns } from "@/lib/shortLinks";
import ShortLinkBox from "../../ShortLinkBox";

export const metadata = { title: "縮網址與 QR 碼" };

// 後台：所有活動與冬夏令營梯次的報名縮網址、QR 碼（做海報用），2026-12-03
export default async function LinksPage() {
  await requireStaff(true);
  const [runs, themes, camps] = await Promise.all([
    sbGet<Run[]>("activity_runs?status=neq.done&select=*&order=created_at.desc&limit=200"),
    sbGet<Theme[]>("activity_themes?select=id,title"),
    sbGet<{ id: string; title: string; run_id: string | null; season_id: string }[]>("camp_programs?run_id=not.is.null&select=id,title,run_id,season_id"),
  ]);
  // 冬夏令營每一季的營隊頁（總海報用）：最近的 4 季
  const seasons = await sbGet<{ id: string; title: string; slug: string; status: string }[]>("camp_seasons?select=id,title,slug,status&order=year.desc,season.desc&limit=4").catch(() => []);
  const seasonLinks = await Promise.all(seasons.map((x) => shortLinkForTarget(`/camp/${x.slug}`)));
  const [links, slots] = await Promise.all([
    shortLinksForRuns(runs.map((r) => r.id)),
    runs.length
      ? sbGet<Pick<Slot, "run_id" | "label" | "times" | "first_start" | "state">[]>(
          `activity_slots?run_id=in.(${runs.map((r) => r.id).join(",")})&state=neq.cancelled&select=run_id,label,times,first_start,state&order=first_start`,
        )
      : Promise.resolve([]),
  ]);
  const tm = new Map(themes.map((t) => [t.id, t as Theme]));
  const campOf = new Map(camps.map((c) => [c.run_id as string, c]));
  const rows = runs
    .filter((r) => tm.has(r.theme_id))
    .map((r) => {
      const s = slots.filter((x) => x.run_id === r.id);
      return { run: r, title: runTitle(r, tm.get(r.theme_id)!), camp: campOf.get(r.id), first: s[0], slotCount: s.length };
    });
  const order: Run["status"][] = ["open", "draft", "closed"];
  const groups = [
    { title: "活動與工作坊", list: rows.filter((x) => !x.camp) },
    { title: "冬夏令營梯次", list: rows.filter((x) => x.camp) },
  ]
    .map((g) => ({ ...g, list: g.list.sort((a, b) => order.indexOf(a.run.status) - order.indexOf(b.run.status) || (a.first?.first_start ?? "9").localeCompare(b.first?.first_start ?? "9")) }))
    .filter((g) => g.list.length > 0);

  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head">
        <h1>縮網址與 QR 碼</h1>
      </div>
      <p className="hint">
        每次開課（冬夏令營每一梯也是）都會自動有一個縮網址，掃了會直接到報名頁；冬夏令營梯次會到營隊報名頁。下載 PNG 放進 Canva 做海報，要印很大張就用 SVG（放大不會糊）。已結束的活動不列在這裡。
      </p>
      {groups.length === 0 && <p className="adm-empty">目前沒有開課。</p>}
      {seasons.length > 0 && (
        <section>
          <h2 className="ph-h">冬夏令營總頁（放總海報）</h2>
          <div className="sl-list">
            {seasons.map((x, i) => (
              <div key={x.id} className="adm-panel sl-item">
                <div className="sl-item-head">
                  <Link href={`/admin/camps/${x.id}`}><strong>{x.title}</strong></Link>
                  <span className={`tag ${x.status === "published" ? "tag-green" : "tag-yellow"}`}>{x.status === "published" ? "已發布" : "草稿"}</span>
                </div>
                <ShortLinkBox link={seasonLinks[i]} name={x.title} compact />
              </div>
            ))}
          </div>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.title}>
          <h2 className="ph-h">{g.title}（{g.list.length}）</h2>
          <div className="sl-list">
            {g.list.map((x) => (
              <div key={x.run.id} className="adm-panel sl-item">
                <div className="sl-item-head">
                  <Link href={`/admin/events/runs/${x.run.id}`}><strong>{x.camp ? x.camp.title : x.title}</strong></Link>
                  <span className={`tag ${x.run.status === "open" ? "tag-green" : x.run.status === "draft" ? "tag-yellow" : "tag-gray"}`}>{RUN_STATUS_LABEL[x.run.status]}</span>
                  {x.first && <span className="hint">{fmtTimes(x.first.times)}{x.slotCount > 1 ? ` 等 ${x.slotCount} 場` : ""}</span>}
                </div>
                <ShortLinkBox link={links.get(x.run.id)} name={x.camp ? x.camp.title : x.title} compact />
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

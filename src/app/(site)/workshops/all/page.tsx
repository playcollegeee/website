import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AUDIENCE_LABEL, getPublishedActivities } from "@/lib/activities";
import { getGalleryThemes, plainText } from "@/lib/events";
import { getFeaturedThemeId } from "@/lib/featured";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "工作坊總覽",
  description: "玩學院開過的工作坊主題，依系列整理。想上哪一堂，湊到 3 人就可以開課。",
  alternates: { canonical: "/workshops/all" },
};

// 官網：所有開過的工作坊，依系列分區（2026-12-02 改版，和「活動與工作坊」頁同一套系列）
// 主題在後台「活動報名 → 主題」管理：選一個系列、勾「列在工作坊總覽」
export default async function WorkshopGalleryPage() {
  const [{ themes: list, openRunThemeIds }, series, featuredId] = await Promise.all([getGalleryThemes(), getPublishedActivities(), getFeaturedThemeId()]);
  // 主打入門排在所屬系列的第一個，標「入門」（2026-12-03）
  const themes = [...list].sort((a, b) => Number(b.id === featuredId) - Number(a.id === featuredId));
  const ids = new Set(series.map((s) => s.id));
  const groups = [
    ...series.map((s) => ({ key: `s-${s.id}`, title: s.title, lead: s.audience_text, audience: s.audience, items: themes.filter((t) => t.activity_id === s.id) })),
    { key: "s-other", title: "其他主題", lead: null, audience: null, items: themes.filter((t) => !t.activity_id || !ids.has(t.activity_id)) },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <section>
        <div className="container">
          <p className="eyebrow">工作坊總覽</p>
          <h1>開過的工作坊，都可以再開</h1>
          <p className="lead">每個主題都是老師親手設計的。看到想上的，按「我想上這堂」留下聯絡方式，湊到 3 人以上就為你們開課。</p>
          <nav className="btn-row ser-nav" aria-label="系列">
            {groups.map((g) => (
              <a key={g.key} href={`#${g.key}`} className="btn btn-sm">{g.title}</a>
            ))}
            <Link href="/workshops" className="btn btn-sm">正在報名的活動</Link>
          </nav>
        </div>
      </section>
      {groups.length === 0 && (
        <section><div className="container"><p className="lead">工作坊整理中，請先看看<Link href="/workshops">正在報名的活動</Link>。</p></div></section>
      )}
      {groups.map((g, gi) => (
        <section key={g.key} id={g.key} className={gi % 2 === 0 ? "bg-yellow" : ""}>
          <div className="container">
            <div className="section-head">
              <h2>{g.title}</h2>
              {(g.audience || g.lead) && (
                <p className="lead ser-lead">
                  {g.audience && <span className={`act-badge aud-${g.audience}`}>{AUDIENCE_LABEL[g.audience]}</span>}
                  {g.lead}
                </p>
              )}
            </div>
            <div className="grid cols-2">
              {g.items.map((t) => (
                <Link key={t.id} href={`/workshops/${t.slug}`} className="card wk-card">
                  {t.cover_url && (
                    <div className="card-img wk-cover">
                      <Image src={t.cover_url} alt={`${t.title}活動照片`} width={800} height={600} sizes="(max-width: 860px) 100vw, 560px" />
                    </div>
                  )}
                  {(t.id === featuredId || openRunThemeIds.has(t.id)) && (
                    <p className="act-badges">
                      {t.id === featuredId && <span className="act-badge wk-intro">入門・第一次來從這堂開始</span>}
                      {openRunThemeIds.has(t.id) && <span className="act-badge wk-open">報名中</span>}
                    </p>
                  )}
                  <h3>{t.title}</h3>
                  {t.audience_text && <p><strong>適合對象：</strong>{t.audience_text}</p>}
                  <p className="wk-sum">{plainText(t.summary)}</p>
                  <span className="wk-more">看照片與介紹 →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}

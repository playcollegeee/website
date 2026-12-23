import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import InterestForm from "@/components/InterestForm";
import RichText, { FlowImage, RichList } from "@/components/RichText";
import { fmtTimes, getSeriesOf, getThemeBySlug, runTitle } from "@/lib/events";
import { site } from "@/lib/content";
import { breadcrumbJsonLd, ldJson, runEventsJsonLd, themeCourseJsonLd } from "@/lib/jsonLd";
import { majorOfSeries, themeSeoText } from "@/lib/seo";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const d = await getThemeBySlug(slug).catch(() => null);
  if (!d) return { title: "工作坊" };
  // 搜尋標題與描述（2026-12-15 SEO）：加上「台中」與對象，描述在句號處截斷，不從句子中間切
  const { title, description } = themeSeoText(d.theme);
  return {
    title,
    description,
    alternates: { canonical: `/workshops/${slug}` },
    // 分享預覽：標題維持主題名稱；預覽圖由同資料夾的 opengraph-image.ts 產生
    openGraph: {
      title: `${d.theme.title}｜${site.name}`,
      description,
      url: `/workshops/${slug}`,
      siteName: `${site.name} ${site.nameEn}`,
      locale: "zh_TW",
      type: "website",
    },
  };
}

// 官網：一個工作坊主題的介紹頁（照片、特色、正在報名的場次、我想上這堂）
export default async function ThemePage({ params }: Props) {
  const { slug } = await params;
  const d = await getThemeBySlug(slug).catch(() => null);
  if (!d) notFound();
  const { theme, photos, runs } = d;
  const series = await getSeriesOf(theme);
  const major = majorOfSeries(series?.title);
  // 結構化資料：課程、麵包屑、正在報名的場次（Event，連到報名頁）
  const jsonLd = [
    themeCourseJsonLd(theme, themeSeoText(theme).description),
    breadcrumbJsonLd([
      { name: "首頁", path: "/" },
      { name: "活動與工作坊", path: "/workshops" },
      { name: theme.title, path: `/workshops/${theme.slug}` },
    ]),
    ...runs.flatMap((r) => runEventsJsonLd(r)),
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      <section>
        <div className="container">
          <p className="eyebrow">
            <Link href="/workshops/all">工作坊總覽</Link>
            {series && <> ／ <Link href={`/workshops/all#s-${series.id}`}>{series.title}</Link></>}
          </p>
          <h1>{theme.title}</h1>
          <RichText text={theme.summary} className="su-intro" />
          <div className="btn-row">
            {runs.length > 0 ? (
              <a href="#runs" className="btn primary btn-star">報名中，看場次</a>
            ) : (
              <a href="#interest" className="btn primary">我想上這堂</a>
            )}
          </div>
        </div>
      </section>

      {photos.length > 0 && (
        <section className="wk-photos-sec">
          <div className="container">
            <div className="wk-photos">
              {photos.map((p, i) => (
                <figure key={p.id} className={i === 0 ? "wk-photo wk-photo-main" : "wk-photo"}>
                  <Image src={p.url} alt={`${theme.title}活動照片 ${i + 1}`} width={p.width} height={p.height} sizes={i === 0 ? "(max-width: 860px) 100vw, 640px" : "(max-width: 860px) 50vw, 300px"} />
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="bg-yellow">
        <div className="container wk-detail">
          <div>
            {theme.highlights.length > 0 && (
              <>
                <h2>這次會玩什麼？</h2>
                <RichList items={theme.highlights} />
              </>
            )}
            {theme.flow_url && (
              <>
                <h2>課程安排</h2>
                <FlowImage url={theme.flow_url} width={theme.flow_width} height={theme.flow_height} title={theme.title} />
              </>
            )}
          </div>
          <dl className="su-facts card">
            {theme.audience_text && (<div><dt>適合對象</dt><dd>{theme.audience_text}</dd></div>)}
            {theme.duration_text && (<div><dt>時間長度</dt><dd>{theme.duration_text}</dd></div>)}
            {theme.includes_text && (<div><dt>費用包含</dt><dd>{theme.includes_text}</dd></div>)}
            {theme.notes_text && (<div><dt>備註</dt><dd>{theme.notes_text}</dd></div>)}
          </dl>
        </div>
      </section>

      {runs.length > 0 && (
        <section id="runs">
          <div className="container">
            <h2>正在報名</h2>
            <div className="grid cols-2">
              {runs.map(({ run, slots }) => (
                <article key={run.id} className="card">
                  <h3>{runTitle(run, theme)}</h3>
                  <ul className="wk-slots">
                    {slots.map((s) => (
                      <li key={s.id}>
                        <strong>{s.label}</strong> {fmtTimes(s.times)}
                        <span className={`su-left ${s.left <= 0 ? "full" : ""}`}>{s.left <= 0 ? "額滿・可候補" : s.left <= 3 ? `剩 ${s.left}` : "可報名"}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="btn-row"><Link href={`/signup/${run.id}`} className="btn primary btn-star">我要報名</Link></div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="interest" className={runs.length > 0 ? "bg-blue" : ""}>
        <div className="container su-narrow">
          <h2>{runs.length > 0 ? "這些時間都不行？" : "我想上這堂"}</h2>
          <p className="lead">留下聯絡方式和方便的時間。同一個主題湊到 3 人以上，我們就為你們開一班；學校、親子館想包班也歡迎。</p>
          <InterestForm themeId={theme.id} themeTitle={theme.title} />
          {/* 想長期學：連到對應的主修介紹頁（2026-12-15 SEO：工作坊與主修頁互相連結） */}
          {major && (
            <p className="hint wk-major-link">
              想長期學？看 <Link href={major.href}>{major.label}</Link>，國小到國中一路銜接。
            </p>
          )}
        </div>
      </section>
    </>
  );
}

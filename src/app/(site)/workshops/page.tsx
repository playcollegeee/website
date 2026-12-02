import type { Metadata } from "next";
import PhotoBackdrop from "@/components/PhotoBackdrop";
import { pageBackdrops } from "@/lib/content";
import Image from "next/image";
import Link from "next/link";
import { AUDIENCE_LABEL, getPublishedActivities, signupHref, type Activity } from "@/lib/activities";
import { fmtTimes, getGalleryThemes, getOpenRuns, runTitle, type RunBundle, type Theme } from "@/lib/events";
import { campRunIds } from "@/lib/camps";

export const metadata: Metadata = {
  title: "活動與工作坊",
  description: "積木故事屋、樂高動滋動、節慶派對、小小職人、3D造物工作坊，每個系列都有新主題。",
  alternates: { canonical: "/workshops" },
};

export const dynamic = "force-dynamic"; // 正在報名的名額要即時

// 官網「活動與工作坊」（2026-12-02 改版）：最上面「正在報名」，下面一個系列一張卡（有報名的系列標「報名中」並排前面）
// 系列＝後台「活動系列」（activities）；主題在後台「活動報名 → 主題」選一個系列
export default async function WorkshopsPage() {
  const [all, allRuns, campIds, gallery] = await Promise.all([
    getPublishedActivities(),
    getOpenRuns().catch(() => []),
    campRunIds(),
    getGalleryThemes(),
  ]);
  // 冬夏令營的報名在營隊頁，這裡不列（2026-11-29 使用者決定），只放一條入口
  const openRuns = allRuns.filter((r) => !campIds.has(r.run.id));
  const campOpen = allRuns.length > openRuns.length;
  const cards = all
    .map((a) => ({
      a,
      runs: openRuns.filter((r) => r.theme.activity_id === a.id),
      themes: gallery.themes.filter((t) => t.activity_id === a.id),
    }))
    // 有正在報名的系列排前面，其他照後台順序
    .sort((x, y) => Number(y.runs.length > 0) - Number(x.runs.length > 0));
  const seriesTitle = new Map(all.map((a) => [a.id, a.title]));

  return (
    <>
      {/* 最上面：刷淡的背景照片輪播（PhotoBackdrop） */}
      <section className="page-top has-backdrop">
        <PhotoBackdrop photos={pageBackdrops.workshops} />
        <div className="container">
          <p className="eyebrow">活動與工作坊</p>
          <h1>從一次體驗開始</h1>
          <p className="lead">每個系列都有新主題。在一次活動裡，從想法、設計到完成作品，帶著成就感回家。</p>
          <nav className="btn-row ser-nav" aria-label="活動系列">
            {openRuns.length > 0 && <a href="#open" className="btn primary">正在報名</a>}
            {cards.length > 1 &&
              cards.map(({ a }) => (
                <a key={a.id} href={`#act-${a.id}`} className="btn btn-sm">
                  {a.title}
                </a>
              ))}
            <Link href="/workshops/all" className="btn btn-sm">工作坊總覽</Link>
          </nav>
        </div>
      </section>

      {campOpen && (
        <div className="cp-wk-banner">
          <div className="container">
            <span>🏕️ 寒暑假營隊報名中，營隊內容與報名都在營隊頁</span>
            <Link href="/camp" className="btn btn-sm primary">看冬夏令營 →</Link>
          </div>
        </div>
      )}

      {/* 正在報名：放在最上面，一進頁面就看得到（2026-12-02 使用者要求維持原本的位置） */}
      {openRuns.length > 0 && (
        <section id="open" className="bg-blue">
          <div className="container">
            <div className="section-head">
              <h2>正在報名</h2>
              <p className="lead">名額有限，報名後依指示匯款，並私訊粉專「已報名」。</p>
            </div>
            <div className="grid cols-2">
              {openRuns.map((r) => {
                const cover = r.run.cover_url || r.theme.cover_url;
                const series = r.theme.activity_id ? seriesTitle.get(r.theme.activity_id) : undefined;
                return (
                  <article key={r.run.id} id={`run-${r.run.id}`} className="card act-card">
                    {cover && (
                      <div className="card-img wk-cover">
                        <Image src={cover} alt={`${r.theme.title}活動照片`} width={800} height={600} sizes="(max-width: 860px) 100vw, 560px" />
                      </div>
                    )}
                    {series && (
                      <p className="act-badges">
                        <a href={`#act-${r.theme.activity_id}`} className="act-badge">{series}系列</a>
                      </p>
                    )}
                    <OpenRun bundle={r} />
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="bg-yellow">
        <div className="container">
          <div className="section-head">
            <h2>活動系列</h2>
            <p className="lead">每個系列都會推出新主題。標示「報名中」的系列，報名場次在上面「正在報名」；其他系列歡迎詢問下一場。</p>
          </div>
          <div className="grid cols-2">
            {cards.map((c) => (
              <SeriesCard key={c.a.id} {...c} />
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="container">
          <h2>想上以前開過的工作坊？</h2>
          <p className="lead">看看所有開過的主題，按「我想上這堂」，湊到 3 人就開課。</p>
          <div className="btn-row">
            <Link href="/workshops/all" className="btn primary">
              工作坊總覽
            </Link>
            <Link href="/contact?type=workshop" className="btn">
              留下聯絡方式
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

// 一個系列一張卡：照片、對象小標籤、介紹、這個系列的主題
function SeriesCard({ a, runs, themes }: { a: Activity; runs: RunBundle[]; themes: Theme[] }) {
  const href = signupHref(a);
  const external = a.signup === "link";
  const isCamp = a.kind === "camp"; // 冬夏令營維持獨立，按鈕帶到營隊頁
  return (
    <article id={`act-${a.id}`} className={`card act-card ser-card ${runs.length > 0 ? "is-open" : ""}`}>
      {a.image_url && (
        <div className="card-img">
          <Image src={a.image_url} alt={`${a.title}活動照片`} width={a.width} height={a.height} sizes="(max-width: 860px) 100vw, 560px" />
        </div>
      )}
      <p className="act-badges">
        <span className={`act-badge aud-${a.audience}`}>{AUDIENCE_LABEL[a.audience]}</span>
        {runs.length > 0 && <span className="act-badge wk-open">報名中</span>}
      </p>
      <h3>{a.title}</h3>
      {a.audience_text && (
        <p>
          <strong>適合對象：</strong>
          {a.audience_text}
        </p>
      )}
      <p>{a.summary}</p>
      {a.schedule_text && (
        <p>
          <strong>時間：</strong>
          {a.schedule_text}
        </p>
      )}
      {a.price_text && (
        <p>
          <strong>費用：</strong>
          {a.price_text}
        </p>
      )}
      {a.tags.length > 0 && (
        <div className="act-tags">
          {a.tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      )}

      {themes.length > 0 && (
        <p className="ser-themes">
          <span>這個系列的主題：</span>
          {themes.map((t, i) => (
            <span key={t.id}>
              {i > 0 && "、"}
              <Link href={`/workshops/${t.slug}`}>{t.title}</Link>
            </span>
          ))}
        </p>
      )}

      <div className="btn-row act-cta">
        {isCamp ? (
          <Link href="/camp" className="btn primary">看冬夏令營</Link>
        ) : runs.length > 0 ? (
          // 報名場次在頁面上方「正在報名」，這裡只放一顆跳過去的按鈕，同一個活動不重複出現
          <a href={`#run-${runs[0].run.id}`} className="btn primary">看報名場次 ↑</a>
        ) : (
          href &&
          (external ? (
            <a href={href} className="btn primary" target="_blank" rel="noopener noreferrer">
              我要報名 ↗
            </a>
          ) : (
            <Link href={href} className="btn primary">
              詢問下一場
            </Link>
          ))
        )}
        {themes.length > 0 && (
          <Link href={`/workshops/all#s-${a.id}`} className="btn">
            看照片與介紹
          </Link>
        )}
      </div>
    </article>
  );
}

// 正在報名的一個開課：名稱、各場次剩餘名額、報名按鈕
function OpenRun({ bundle: { run, theme, slots } }: { bundle: RunBundle }) {
  return (
    <div className="ser-run">
      <h4>{runTitle(run, theme)}</h4>
      {theme.audience_text && <p className="hint">適合對象：{theme.audience_text}</p>}
      <ul className="wk-slots">
        {slots.map((s) => (
          <li key={s.id}>
            <strong>{s.label}</strong> {fmtTimes(s.times)}
            <span className={`su-left ${s.left <= 0 ? "full" : ""}`}>{s.left <= 0 ? "額滿・可候補" : s.left <= 3 ? `剩 ${s.left}` : "可報名"}</span>
          </li>
        ))}
      </ul>
      <Link href={`/signup/${run.id}`} className="btn primary">我要報名</Link>
    </div>
  );
}

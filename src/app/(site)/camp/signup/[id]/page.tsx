import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlowImage, RichList } from "@/components/RichText";
import SignupForm, { type ExtraCamp } from "@/components/SignupForm";
import { mapUrl, site } from "@/lib/content";
import { fmtTimes, getRunBundle, getSettings } from "@/lib/events";
import { ldJson, runEventsJsonLd } from "@/lib/jsonLd";
import { cleanText } from "@/lib/seo";
import { SEASON_LABEL } from "@/lib/campTypes";
import {
  CAMP_PROMISE,
  MAJOR_INFO,
  SEAT_TEXT,
  STAGE_NAME,
  campSignupHref,
  earlyDaysLeft,
  fmtDays,
  fmtMd,
  getProgramSignup,
  isPending,
  PRICE_KEY_EARLY,
  PRICE_KEY_REGULAR,
  activePrices,
  toCard,
  todayTw,
  cropStyle,
} from "@/lib/camps";

export const dynamic = "force-dynamic"; // 名額要即時

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const d = await getProgramSignup(id).catch(() => null);
  if (!d || d.season.status !== "published") return { title: "營隊報名", robots: { index: false, follow: false } };
  const p = d.bundle.program;
  const c = toCard(d.bundle, d.index);
  // 搜尋標題與描述（2026-12-15 SEO）：營隊名稱＋「2027 台中兒童冬令營報名」，描述補上日期、天數、年級
  const facts = [
    c.days.length ? `${d.season.title}・${fmtDays(c.days)}（${c.days.length} 天全天）` : d.season.title,
    c.grade_text && `適合${c.grade_text}`,
    c.takeaway && `帶回作品：${c.takeaway}`,
    "台中北屯 玩學院 Play Collegeee",
  ].filter(Boolean);
  return {
    title: `${p.title}｜${d.season.year} 台中兒童${SEASON_LABEL[d.season.season]}報名`,
    description: [cleanText(p.tagline || d.season.headline, 80).replace(/[。！!]+$/, ""), ...facts].filter(Boolean).join("。") + "。",
    openGraph: {
      title: `報名｜${d.season.title}｜${p.title}｜${site.name}`,
      description: p.tagline || d.season.headline || undefined,
      url: campSignupHref(id),
      siteName: `${site.name} ${site.nameEn}`,
      locale: "zh_TW",
      type: "website",
    },
    alternates: { canonical: campSignupHref(id) },
  };
}

// 官網：冬夏令營的報名頁（2026-11-29 使用者決定：營隊報名和活動工作坊分開，版面跟營隊頁一致）
// 報名表、名額、對帳仍然沿用活動報名（SignupForm → /api/signup → book_activity）
export default async function CampSignupPage({ params }: Props) {
  const { id } = await params;
  const d = await getProgramSignup(id).catch(() => null);
  if (!d || d.season.status !== "published") notFound();
  const { season: s, bundles, index, bundle: b } = d;
  const today = todayTw();
  const card = toCard(b, index, today);
  const runB = b.run && b.run.status !== "draft" ? await getRunBundle(b.run.id).catch(() => null) : null;
  const settings = await getSettings();
  const slots = (runB?.slots ?? []).filter((x) => x.state !== "cancelled");
  const run = runB?.run ?? null;
  const theme = runB?.theme ?? null;
  // 價格：早鳥期間自動帶早鳥價、過了自動帶正常價格（2026-11-29 使用者決定）
  const prices = run ? activePrices(run.prices, s.early_until, today) : [];
  const regular = run?.prices.find((p) => p.key === PRICE_KEY_REGULAR) ?? null;
  const earlyPrice = prices.find((p) => p.key === PRICE_KEY_EARLY) ?? null;
  const open = !!run && run.status === "open" && slots.length > 0 && prices.length > 0 && !(run.deadline && today > run.deadline);
  const poster = b.program.poster?.url || run?.cover_url || b.program.cover_url; // 梯次海報優先
  const early = earlyDaysLeft(s, today);
  const bring = s.bring.split("\n").map((x) => x.trim()).filter(Boolean);
  const others = bundles.map((x, i) => toCard(x, i, today)).filter((c) => c.id !== card.id);
  // 一次報名多梯次（2026-12-12 使用者要求）：同一季其他開放報名、有價格的梯次，可以在報名表一起勾選
  const extraCamps: ExtraCamp[] = bundles.flatMap((x, i) => {
    if (i === index || !x.run || x.run.status !== "open" || (x.run.deadline && today > x.run.deadline)) return [];
    const sl = x.slots.find((y) => y.state !== "cancelled");
    const pr = activePrices(x.run.prices, s.early_until, today).find((p) => Math.max(p.seats, 1) === 1);
    if (!sl || !pr || (sl.left <= 0 && !sl.waitlist)) return [];
    return [{
      runId: x.run.id,
      slotId: sl.id,
      title: x.program.title,
      daysText: `${bundles.length > 1 ? `第 ${i + 1} 梯・` : ""}${fmtDays(x.days)}（${x.days.length} 天）`,
      amount: pr.amount,
      priceLabel: pr.key === PRICE_KEY_EARLY ? "早鳥價" : "每位",
      early: pr.key === PRICE_KEY_EARLY,
      left: sl.left,
      waitlist: sl.waitlist,
    }];
  });
  const seatText = card.seat === "few" && card.left ? `剩 ${card.left} 位` : SEAT_TEXT[card.seat];

  // 結構化資料（2026-12-15 SEO）：這個營隊的 Event，價格只放現在報得到的（早鳥期間是早鳥價）
  const jsonLd = runB && run ? runEventsJsonLd({ ...runB, run: { ...run, prices } }, { url: campSignupHref(b.program.id), name: `${s.title}｜${card.title}` }) : [];

  return (
    <div className={`cp cp-${s.season}`}>
      {jsonLd.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />}
      {/* 上方：和營隊頁同一套首屏樣式 */}
      <section className="cp-hero cp-su-hero">
        <span className="cp-flakes" aria-hidden="true" />
        <div className="container cp-su-head">
          <p className="cp-back">
            <Link href={`/camp/${s.slug}`}>← {s.title} 全部營隊</Link>
          </p>
          <p className="eyebrow">{s.title}｜{bundles.length > 1 ? `第 ${index + 1} 梯・` : ""}營隊報名</p>
          <h1>{card.title}</h1>
          {card.tagline && <p className="cp-headline">{card.tagline}</p>}
          <ul className="cp-facts">
            <li><span aria-hidden="true">📅</span>{fmtDays(card.days)}（{card.days.length} 天）</li>
            <li><span aria-hidden="true">⏰</span>{card.time_text}・全天</li>
            <li>
              <span aria-hidden="true">🧒</span>
              {card.grade_text || card.stages.map((x) => STAGE_NAME[x]).join("、") || "—"}
            </li>
            <li className={`cp-m-${card.major} cp-fact-major`}>{MAJOR_INFO[card.major].short}</li>
            <li className={`cp-seat cp-s-${card.seat} inline`}>{seatText}</li>
            <li><span aria-hidden="true">👩‍🏫</span>{CAMP_PROMISE}</li>
          </ul>
        </div>
      </section>

      {early !== null && (
        <div className="cp-early" role="note">
          <div className="container cp-early-inner">
            <strong>🐣 早鳥優惠</strong>
            <span>{s.early_text || `${fmtMd(s.early_until!)} 前完成報名享早鳥優惠`}</span>
            <span className="cp-count">{early === 0 ? "今天截止！" : <>還剩 <b>{early}</b> 天</>}</span>
          </div>
        </div>
      )}

      <section className="cp-su">
        <div className={`container su-layout cp-c-${card.color}`}>
          {/* 左：營隊內容 */}
          <div className="su-info cp-su-info">
            {poster && (
              <div className="su-cover cp-su-poster">
                <Image src={poster} alt={`${card.title}海報`} width={1200} height={1500} sizes="(max-width: 960px) 100vw, 520px" preload fetchPriority="high" />
              </div>
            )}

            {card.highlights.length > 0 && (
              <div className="cp-su-block">
                <h2>營隊重點</h2>
                <RichList items={card.highlights} className="cp-hl" />
              </div>
            )}

            {card.schedule.length > 0 && (
              <div className="cp-su-block">
                <h2>每天做什麼</h2>
                <ol className="cp-sched">
                  {card.schedule.map((x, i) => (
                    <li key={x.day}>
                      <span className="cp-sched-day">Day {i + 1}<small>{fmtMd(x.day)}</small></span>
                      <span className="cp-sched-slots">
                        {x.am && <span><em>上午</em>{x.am}</span>}
                        {x.pm && <span><em>下午</em>{x.pm}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {theme?.flow_url && (
              <div className="cp-su-block">
                <h2>課程安排</h2>
                <FlowImage url={theme.flow_url} width={theme.flow_width} height={theme.flow_height} title={card.title} />
              </div>
            )}

            {card.takeaway && <p className="cp-take"><span aria-hidden="true">🎁</span> 帶回家：{card.takeaway}</p>}

            <dl className="cp-info cp-su-facts">
              {slots[0] && (slots[0].venue || slots[0].address) && (
                <div><dt>地點</dt><dd>{[slots[0].venue, slots[0].address].filter(Boolean).join("，")} <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="cp-map-inline">地圖 ↗</a></dd></div>
              )}
              {prices.length > 0 && (
                <div>
                  <dt>{earlyPrice ? "早鳥優惠價" : "費用"}</dt>
                  <dd>
                    {earlyPrice ? (
                      <span className="cp-price">
                        <b>${earlyPrice.amount.toLocaleString("en-US")}</b>
                        {regular && regular.amount > earlyPrice.amount && (
                          <>
                            <s>${regular.amount.toLocaleString("en-US")}</s>
                            <em>省 ${(regular.amount - earlyPrice.amount).toLocaleString("en-US")}</em>
                          </>
                        )}
                        {s.early_until && <small>{fmtMd(s.early_until)} 前報名</small>}
                      </span>
                    ) : (
                      prices.map((p) => <span key={p.key} className="su-fee">${p.amount.toLocaleString("en-US")}</span>)
                    )}
                  </dd>
                </div>
              )}
              {run?.deadline && <div><dt>報名截止</dt><dd>{fmtMd(run.deadline)}</dd></div>}
            </dl>
            {slots.some((x) => x.min_seats > 0) && (
              <p className="hint">最低開課人數 {slots[0].min_seats} 人，未達開課人數會在開課前通知並全額退費。</p>
            )}

            {(bring.length > 0 || (s.pickup && !isPending(s.pickup))) && (
              <div className="cp-su-block cp-su-prep">
                {bring.length > 0 && (
                  <div>
                    <h3>🎒 要帶什麼</h3>
                    <ul className="cp-bring">{bring.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                )}
                {s.pickup && !isPending(s.pickup) && (
                  <div>
                    <h3>📍 地點與接送</h3>
                    <p className="cp-pre">{s.pickup}</p>
                    <a className="btn btn-sm cp-map" href={mapUrl} target="_blank" rel="noopener noreferrer">🗺️ 用 Google 地圖導航 ↗</a>
                  </div>
                )}
              </div>
            )}
            <p className="hint">
              還有疑問？看看 <Link href={`/camp/${s.slug}#faq`}>家長 Q&A</Link>，或私訊{" "}
              <a href={site.line} target="_blank" rel="noopener noreferrer">LINE</a>、
              <a href={site.facebook} target="_blank" rel="noopener noreferrer">FB 粉專</a>、
              <a href={site.instagram} target="_blank" rel="noopener noreferrer">IG</a>。
            </p>
          </div>

          {/* 右：報名表（沿用活動報名） */}
          <div id="form" className="su-form-wrap card cp-su-form">
            <p className="cp-su-form-tag">{s.title}・{card.title}</p>
            {open && run && theme ? (
              <SignupForm
                runId={run.id}
                who={run.who}
                unit={run.unit}
                payMode={run.pay_mode}
                prices={prices}
                questions={run.questions ?? []}
                refundText={run.refund_text || settings.refund || ""}
                gradeMin={theme.grade_min}
                gradeMax={theme.grade_max}
                extraCamps={extraCamps}
                multiDiscounts={s.multi_discounts ?? []}
                slots={slots.map((x) => ({
                  id: x.id,
                  label: x.label,
                  timesText: fmtTimes(x.times),
                  place: [x.venue, x.area].filter(Boolean).join("・"),
                  left: x.left,
                  capacity: x.capacity,
                  waitlist: x.waitlist,
                  confirmed: x.state === "confirmed",
                }))}
              />
            ) : (
              <div>
                <h2>{card.seat === "closed" ? "這一梯報名已截止" : "這一梯即將開放報名"}</h2>
                <p className="hint">
                  {card.seat === "closed" ? "看看其他梯次，或留言讓我們知道你想參加下一次。" : "留下聯絡方式，開放報名時第一時間通知您。"}
                </p>
                <div className="btn-row">
                  <Link className="btn primary" href={card.notify_href}>開放時通知我</Link>
                  <Link className="btn" href={`/camp/${s.slug}#camps`}>看其他營隊</Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 其他梯次 */}
      {others.length > 0 && (
        <section className="cp-su-others bg-yellow">
          <div className="container">
            <div className="section-head">
              <p className="eyebrow">MORE CAMPS</p>
              <h2>{s.title}的其他營隊</h2>
            </div>
            <div className="cp-cards">
              {others.map((c) => (
                <article key={c.id} className={`cp-card cp-c-${c.color}`}>
                  <Link href={c.signup_href ?? `/camp/${s.slug}#camp-${c.id}`} className="cp-card-hit" aria-label={`${c.title}`} />
                  <div className="cp-card-img">
                    {c.cover_url ? (
                      <Image src={c.cover_url} alt="" width={640} height={800} sizes="(max-width: 700px) 100vw, 360px" style={cropStyle(c.cover_crop)} />
                    ) : (
                      <div className="cp-card-ph" aria-hidden="true"><img src="/brand/parts/roof.png" alt="" /></div>
                    )}
                    <span className={`cp-seat cp-s-${c.seat}`}>{c.seat === "few" && c.left ? `剩 ${c.left} 位` : SEAT_TEXT[c.seat]}</span>
                  </div>
                  <div className="cp-card-body">
                    <p className="cp-date">{fmtDays(c.days)}<span>・{c.days.length} 天</span></p>
                    <h3>{c.title}</h3>
                    {c.tagline && <p className="cp-tagline">{c.tagline}</p>}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 手機底部：直接跳到報名表 */}
      {open && (
        <div className="cp-sticky show cp-su-sticky">
          <span>{card.title}</span>
          <a href="#form" className="btn primary btn-sm btn-star">填報名表</a>
        </div>
      )}
    </div>
  );
}

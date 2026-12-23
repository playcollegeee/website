import type { Metadata } from "next";
import { cleanText, themeSeoText } from "@/lib/seo";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import RichText, { FlowImage, RichList } from "@/components/RichText";
import SignupForm from "@/components/SignupForm";
import SignupJumpBar from "@/components/SignupJumpBar";
import { site } from "@/lib/content";
import { fmtTimes, getRunBundle, getSettings, runTitle, WHO_LABEL } from "@/lib/events";
import { isUuid } from "@/lib/supabase";
import { campSignupHref, getCampOfRun } from "@/lib/camps";
import { ldJson, runEventsJsonLd } from "@/lib/jsonLd";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const b = isUuid(id) ? await getRunBundle(id).catch(() => null) : null;
  if (!b || b.run.status === "draft") return { title: "活動報名" };
  return {
    title: `報名｜${runTitle(b.run, b.theme)}`,
    // 描述（2026-12-15 SEO）：開課有自己的介紹就用它（在句號處截斷＋對象與時間），沒有就用主題的搜尋描述
    description: b.run.intro
      ? [
          cleanText(b.run.intro, 100),
          b.theme.audience_text && `適合：${b.theme.audience_text}。`,
          b.theme.duration_text && `時間：${b.theme.duration_text}。`,
          "台中 玩學院 Play Collegeee。",
        ]
          .filter(Boolean)
          .join(" ")
      : themeSeoText(b.theme).description,
    alternates: { canonical: `/signup/${id}` },
  };
}

// 官網：一次開課的報名頁（左邊課程資訊、右邊報名表；手機上下排列）
export default async function SignupPage({ params }: Props) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // 冬夏令營的開課改到營隊報名頁（2026-11-29 使用者決定：營隊報名不和活動工作坊混在一起）
  const camp = await getCampOfRun(id);
  if (camp?.published) redirect(campSignupHref(camp.programId));
  const bundle = await getRunBundle(id).catch(() => null);
  if (!bundle || bundle.run.status === "draft") notFound();
  const { run, theme, slots: allSlots } = bundle;
  // 依上課日期排序（2026-12-09：同一個開課有好幾個日期時，家長從早到晚挑）
  const slots = allSlots
    .filter((s) => s.state !== "cancelled")
    .sort((a, b) => (a.first_start ?? "9").localeCompare(b.first_start ?? "9") || a.sort - b.sort);
  const sameLabel = new Set(slots.map((s) => s.label)).size <= 1;
  const samePlace = new Set(slots.map((s) => `${s.venue ?? ""}|${s.address ?? ""}`)).size <= 1;
  const settings = await getSettings();
  const title = runTitle(run, theme);
  const cover = run.cover_url || theme.cover_url;
  const open = run.status === "open";

  const events = runEventsJsonLd({ ...bundle, slots });
  return (
    <section>
      {events.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(events) }} />}
      <div className="container su-layout">
        <div className="su-info">
          <p className="eyebrow">活動報名</p>
          <h1>{title}</h1>
          {/* 手機首屏重點（2026-12-10 報名完成率改善）：廣告點進來的家長在手機上要滑過整張海報和介紹（約 2,400px）
              才看得到日期與費用；這裡先列日期、費用、地點和報名按鈕。電腦版右邊就是報名表，不顯示 */}
          {open && slots.length > 0 && run.prices.length > 0 && (
            <div className="su-quick">
              <dl>
                <div>
                  <dt>日期</dt>
                  <dd>
                    {slots.map((s) => (
                      <span key={s.id} className="su-quick-date">{fmtTimes(s.times)}</span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>費用</dt>
                  <dd>{run.prices.map((p) => `${p.label} $${p.amount.toLocaleString("en-US")}`).join("｜")}</dd>
                </div>
                {(slots[0].area || slots[0].venue) && (
                  <div>
                    <dt>地點</dt>
                    <dd>{[slots[0].area, slots[0].venue].filter(Boolean).join("・")}</dd>
                  </div>
                )}
              </dl>
              <a href="#form" className="btn primary btn-star">我要報名（約 2 分鐘）</a>
            </div>
          )}
          {cover && (
            <div className="su-cover">
              <Image src={cover} alt={`${title}活動照片`} width={1200} height={900} sizes="(max-width: 960px) 100vw, 520px" preload fetchPriority="high" />
            </div>
          )}
          <RichText text={run.intro || theme.summary} className="su-intro" />
          <dl className="su-facts">
            {theme.audience_text && (
              <div>
                <dt>適合對象</dt>
                {/* 主題文字已經寫了「大人小孩都可以」之類的就不再重複加 */}
                <dd>{theme.audience_text.includes(WHO_LABEL[run.who]) ? theme.audience_text : `${theme.audience_text}（${WHO_LABEL[run.who]}）`}</dd>
              </div>
            )}
            {theme.duration_text && (<div><dt>時間長度</dt><dd>{theme.duration_text}</dd></div>)}
            {slots.length === 1 ? (
              slots.map((s) => (
                <div key={s.id}>
                  <dt>{s.label}</dt>
                  <dd>
                    {fmtTimes(s.times)}
                    {(s.venue || s.address) && <><br />{[s.venue, s.address].filter(Boolean).join("，")}</>}
                  </dd>
                </div>
              ))
            ) : (
              <>
                {/* 好幾個場次：一行一個日期，挑一場參加；地點都一樣就只寫一次 */}
                <div>
                  <dt>可選場次</dt>
                  <dd>
                    <ul className="su-slot-list">
                      {slots.map((s) => (
                        <li key={s.id}>
                          {fmtTimes(s.times)}
                          {!sameLabel && <small>（{s.label}）</small>}
                          {!samePlace && (s.venue || s.address) && <small><br />{[s.venue, s.address].filter(Boolean).join("，")}</small>}
                        </li>
                      ))}
                    </ul>
                    <small className="hint">每個場次內容相同，挑一場參加即可。</small>
                  </dd>
                </div>
                {samePlace && (slots[0].venue || slots[0].address) && (
                  <div>
                    <dt>地點</dt>
                    <dd>{[slots[0].venue, slots[0].address].filter(Boolean).join("，")}</dd>
                  </div>
                )}
              </>
            )}
            {run.prices.length > 0 && (
              <div>
                <dt>費用</dt>
                <dd>
                  {run.prices.map((p) => (
                    <span key={p.key} className="su-fee">{p.label} ${p.amount.toLocaleString("en-US")}</span>
                  ))}
                </dd>
              </div>
            )}
            {theme.includes_text && (<div><dt>費用已含</dt><dd>{theme.includes_text}</dd></div>)}
            {theme.notes_text && (<div><dt>備註</dt><dd>{theme.notes_text}</dd></div>)}
            {run.deadline && (<div><dt>報名截止</dt><dd>{run.deadline.replaceAll("-", "/")}</dd></div>)}
          </dl>
          {theme.highlights.length > 0 && (
            <>
              <h2 className="su-h">課程特色</h2>
              <RichList items={theme.highlights} />
            </>
          )}
          {theme.flow_url && (
            <>
              <h2 className="su-h">課程安排</h2>
              <FlowImage url={theme.flow_url} width={theme.flow_width} height={theme.flow_height} title={theme.title} />
            </>
          )}
          {/* 最低人數填 0（或沒填）的場次不寫，全部都是 0 就整行不顯示 */}
          {slots.some((s) => s.min_seats > 0) && (
            <p className="hint">
              最低開課人數：
              {slots
                .filter((s) => s.min_seats > 0)
                .map((s) => `${s.label} ${s.min_seats} ${run.unit === "group" ? "組" : "人"}`)
                .join("、")}
              。未達開課人數會在開課前通知並全額退費。
            </p>
          )}
          {settings.team && (
            <>
              <h2 className="su-h">團隊介紹</h2>
              <p className="su-pre hint">{settings.team}</p>
            </>
          )}
          <p className="hint">
            有問題歡迎私訊 <a href={site.line} target="_blank" rel="noopener noreferrer">LINE</a>、<a href={site.facebook} target="_blank" rel="noopener noreferrer">FB 粉專</a> 或{" "}
            <a href={site.instagram} target="_blank" rel="noopener noreferrer">IG</a>。
            {theme.in_gallery && <> 看看<Link href={`/workshops/${theme.slug}`}>這個主題的更多照片</Link>。</>}
          </p>
        </div>

        <div className="su-form-wrap card" id="form">
          {open && slots.length > 0 && run.prices.length > 0 ? (
            <SignupForm
              runId={run.id}
              who={run.who}
              unit={run.unit}
              payMode={run.pay_mode}
              prices={run.prices}
              questions={run.questions ?? []}
              refundText={run.refund_text || settings.refund || ""}
              gradeMin={theme.grade_min}
              gradeMax={theme.grade_max}
              slots={slots.map((s) => ({
                id: s.id,
                label: s.label,
                timesText: fmtTimes(s.times),
                place: [s.venue, s.area].filter(Boolean).join("・"),
                left: s.left,
                capacity: s.capacity,
                waitlist: s.waitlist,
                confirmed: s.state === "confirmed",
              }))}
            />
          ) : (
            <div>
              <h2>{run.status === "done" ? "這個活動已經結束了" : "目前沒有開放報名"}</h2>
              <p className="hint">想參加下一場嗎？</p>
              <div className="btn-row">
                {theme.in_gallery ? (
                  <Link className="btn primary" href={`/workshops/${theme.slug}#interest`}>我想上這堂</Link>
                ) : (
                  <Link className="btn primary" href="/workshops">看其他活動</Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* 手機底部：直接跳到報名表（2026-12-06 使用者要求） */}
      {open && slots.length > 0 && run.prices.length > 0 && <SignupJumpBar title={theme.title} />}
    </section>
  );
}

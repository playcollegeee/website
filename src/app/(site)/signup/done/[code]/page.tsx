import type { Metadata } from "next";
import Link from "next/link";
import CopyButton from "@/components/CopyButton";
import PayReportForm from "@/components/PayReportForm";
import { site } from "@/lib/content";
import { fmtDays, getCampOfRun, isoToYmd } from "@/lib/camps";
import { canPay, fmtTimes, getBookingByToken, getBookingsSentTogether, getRunBundle, getSettings, gradeLabel, money, runTitle } from "@/lib/events";
import { isUuid } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "報名查詢", robots: { index: false, follow: false } };

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ t?: string; miss?: string }> };

// 一次報名多梯次的清單用短日期：1/25（一）～1/29（五）・5 天
function shortDays(times: { start: string }[]): string {
  const days = [...new Set(times.map((t) => isoToYmd(t.start)))].sort();
  return days.length ? `${fmtDays(days)}・${days.length} 天` : "";
}

const STATUS_TEXT: Record<string, string> = {
  registered: "已收到，確定開課後通知匯款",
  pending: "待匯款",
  paid: "報名完成",
  waitlist: "候補中",
  cancelled: "已取消",
  refunded: "已退款",
};

// 家長的報名查詢頁：報名完成後自動帶到這裡，也可以用私訊裡的連結回來看狀態、回填末五碼
export default async function BookingDonePage({ params, searchParams }: Props) {
  const { code } = await params;
  const { t, miss } = await searchParams;
  const found = await getBookingByToken(code.toUpperCase(), t ?? "").catch(() => null);

  if (!found) {
    return (
      <section>
        <div className="container su-narrow">
          <h1>找不到這筆報名</h1>
          <p className="lead">請確認連結是否完整（從私訊或 Email 裡的連結點進來），或直接私訊我們。</p>
          <div className="btn-row">
            <a className="btn line" href={site.line} target="_blank" rel="noopener noreferrer">LINE 私訊</a>
            <a className="btn" href={site.facebook} target="_blank" rel="noopener noreferrer">私訊 FB 粉專</a>
            <a className="btn" href={site.instagram} target="_blank" rel="noopener noreferrer">私訊 IG</a>
          </div>
        </div>
      </section>
    );
  }

  const { booking: b, people, run, theme, slot } = found;
  const settings = await getSettings();
  // 冬夏令營的報名：用營隊頁的顏色與返回連結（2026-11-29）
  const camp = await getCampOfRun(run.id);
  const title = runTitle(run, theme);
  // 冬夏令營一次報名多梯次（2026-12-12）：同一次送出的其他梯次一起列出，匯款可以合併
  const together = (await getBookingsSentTogether(t ?? "", b.id).catch(() => [])).filter((x) => x.run && x.theme);
  const missRuns = (
    await Promise.all(
      (miss ?? "").split(",").filter((x) => isUuid(x)).slice(0, 6).map((id) => getRunBundle(id).catch(() => null)),
    )
  ).filter((x) => x !== null);
  const all = [
    { booking: b, run, theme, slot, title },
    ...together.map((x) => ({ booking: x.booking, run: x.run!, theme: x.theme!, slot: x.slot, title: runTitle(x.run!, x.theme!) })),
  ];
  const multi = all.length > 1;
  const payList = all.filter((x) => canPay(x.booking, x.run, x.slot));
  const payable = payList.length > 0;
  const payTotal = payList.reduce((n, x) => n + x.booking.amount, 0);
  const dmText = multi
    ? `您好，我已報名${all.map((x) => `「${x.title}」（報名編號 ${x.booking.code}）`).join("、")}，參加者：${people.map((p) => p.name).join("、")}。`
    : `您好，我已報名「${title}」${slot ? `（${slot.label}）` : ""}，報名編號 ${b.code}，參加者：${people.map((p) => p.name).join("、")}。`;

  const head: Record<string, { h: string; p: string; cls: string }> = {
    registered: { h: "報名資料收到了！", p: "確定開課後我們會私訊通知您匯款資訊，目前不用先匯款。", cls: "ok" },
    pending: payable
      ? { h: "報名資料收到了！請完成匯款", p: "匯款後在下方填帳號末五碼，我們對帳後會私訊通知您報名完成。", cls: "ok" }
      : { h: "報名資料收到了！", p: "確定開課後我們會私訊通知您匯款資訊。", cls: "ok" },
    paid: { h: "報名完成 🎉", p: "已收到您的款項，上課前我們會再提醒您。", cls: "ok" },
    waitlist: { h: "已幫您登記候補", p: "目前名額已滿，有名額釋出會第一時間私訊通知您，不用先匯款。", cls: "ok" },
    cancelled: { h: "這筆報名已取消", p: b.cancel_reason ? `原因：${b.cancel_reason}` : "有疑問請私訊我們。", cls: "err" },
    refunded: { h: "這筆報名已取消並退款", p: b.refund_amount !== null ? `退款金額 ${money(b.refund_amount)} 元。` : "", cls: "err" },
  };
  const h = multi && payable && b.status !== "pending"
    ? { h: "報名資料收到了！請完成匯款", p: "下面列出這次報名的每一個梯次，匯款後填帳號末五碼，我們對帳後會私訊通知您。", cls: "ok" }
    : head[b.status];

  return (
    <section className={camp ? `cp cp-${camp.season} cp-done` : undefined}>
      <div className="container su-narrow">
        {camp && (
          <p className="cp-back">
            <Link href={`/camp/${camp.slug}`}>← {camp.title}</Link>
          </p>
        )}
        <p className="eyebrow">{camp ? `${camp.title}｜報名查詢` : "報名查詢"}</p>
        <h1>{multi ? `一次報名 ${all.length} 個梯次` : title}</h1>
        <div className={`notice ${h.cls} pop-in`}>
          <p style={{ margin: 0 }}>{h.h}</p>
          <p style={{ margin: "6px 0 0", fontWeight: 400 }}>{h.p}</p>
        </div>

        {!multi && (
          <div className="card su-receipt">
            <dl className="su-facts">
              <div><dt>報名編號</dt><dd><strong className="su-code">{b.code}</strong></dd></div>
              {slot && (
                <div>
                  <dt>{slot.label}</dt>
                  <dd>
                    {fmtTimes(slot.times)}
                    {(slot.venue || slot.address) && <><br />{[slot.venue, slot.address].filter(Boolean).join("，")}</>}
                  </dd>
                </div>
              )}
              <div>
                <dt>參加者</dt>
                <dd>{people.map((p) => `${p.name}${p.grade !== null ? `（${gradeLabel(p.grade)}）` : p.kind === "adult" ? "（大人）" : ""}`).join("、")}</dd>
              </div>
              <div><dt>方案</dt><dd>{b.price_label}{b.qty > 1 ? ` × ${b.qty}` : ""}</dd></div>
              <div><dt>應繳金額</dt><dd><strong>${money(b.amount)}</strong></dd></div>
              {theme.notes_text && (<div><dt>備註</dt><dd>{theme.notes_text}</dd></div>)}
            </dl>
          </div>
        )}

        {multi && (
          <div className="card su-receipt">
            <h2 className="su-h">這次一起報名的梯次</h2>
            <p className="hint">參加者：{people.map((p) => `${p.name}${p.grade !== null ? `（${gradeLabel(p.grade)}）` : p.kind === "adult" ? "（大人）" : ""}`).join("、")}</p>
            <ul className="su-multi">
              {all.map((x) => (
                <li key={x.booking.id}>
                  <span>
                    <strong>{x.title}</strong>
                    <small>{x.slot ? shortDays(x.slot.times) : ""}</small>
                    <small>報名編號 {x.booking.code}・{STATUS_TEXT[x.booking.status] ?? ""}</small>
                  </span>
                  <b>${money(x.booking.amount)}</b>
                </li>
              ))}
            </ul>
            {payable && (
              <p className="su-multi-sum">
                合計應繳 <strong>${money(payTotal)}</strong>
                <small>可以合併成一筆匯款，末五碼填一次就好{payList.length < all.length ? "（候補或還沒確定開課的梯次，確定後再另外通知匯款）" : ""}</small>
              </p>
            )}
          </div>
        )}

        {missRuns.length > 0 && (
          <div className="notice err">
            <p style={{ margin: 0 }}>以下梯次這次沒有報名成功：{missRuns.map((x) => runTitle(x.run, x.theme)).join("、")}</p>
            <p style={{ margin: "6px 0 0", fontWeight: 400 }}>可能剛好額滿或已截止，請私訊我們，或回到營隊頁另外報名。</p>
          </div>
        )}

        {payable && (
          <div className="card su-receipt">
            <h2 className="su-h">匯款資訊{multi ? `（合計 $${money(payTotal)}）` : ""}</h2>
            {settings.bank?.trim() ? <p className="su-pre">{settings.bank}</p> : <p className="hint">匯款資訊會由我們私訊提供給您。</p>}
            <PayReportForm code={b.code} token={t ?? ""} current={payList[0]?.booking.pay_last5 ?? b.pay_last5} />
          </div>
        )}

        {["registered", "pending", "waitlist", "paid"].includes(b.status) && (
          <div className="card su-receipt">
            <h2 className="su-h">別忘了私訊我們「已報名」</h2>
            <p className="hint">私訊後我們才能傳送匯款確認與上課提醒給您，建議加 LINE，之後的通知都從 LINE 傳。可以直接複製下面這段：</p>
            <p className="su-dm">{dmText}</p>
            <div className="btn-row">
              <CopyButton text={dmText} label="複製訊息" className="btn" />
              <a className="btn line" href={site.line} target="_blank" rel="noopener noreferrer">加 LINE 並私訊</a>
              <a className="btn" href={site.facebook} target="_blank" rel="noopener noreferrer">私訊 FB 粉專</a>
              <a className="btn" href={site.instagram} target="_blank" rel="noopener noreferrer">私訊 IG</a>
            </div>
          </div>
        )}

        <p className="hint">
          請把這一頁加入書籤，之後可以回來查看報名狀態。{camp ? <Link href={`/camp/${camp.slug}#camps`}>看看其他營隊</Link> : <Link href="/workshops">看看其他活動</Link>}
        </p>
      </div>
    </section>
  );
}

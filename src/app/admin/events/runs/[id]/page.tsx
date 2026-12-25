import Link from "next/link";
import { notFound } from "next/navigation";
import CopyButton from "@/components/CopyButton";
import { requireStaff } from "@/lib/staff";
import { isUuid, sbGet } from "@/lib/supabase";
import {
  bookingLink,
  buildMessage,
  fmtTimes,
  getSettings,
  gradeLabel,
  money,
  RUN_STATUS_LABEL,
  runTitle,
  siteUrl,
  suggestRefund,
  TEMPLATE_KEYS,
  UNIT_LABEL,
  WHO_LABEL,
  PAY_MODE_LABEL,
} from "@/lib/events";
import { forwardRunId, openRunOfTheme, shortLinksForRuns, shortUrlText } from "@/lib/shortLinks";
import type { Run } from "@/lib/eventTypes";
import ShortLinkBox from "../../../ShortLinkBox";
import ActBtn from "../../ActBtn";
import { copyRun, deleteRun, saveRun, saveSlot, setRunStatus } from "../../actions";
import { buildQueue, loadRunDetail, loadTogetherDetails } from "../../data";
import BookingRow from "./BookingRow";
import RunEditor from "./RunEditor";
import SlotCard from "./SlotCard";
import SlotEditor from "./SlotEditor";

export const metadata = { title: "開課與報名名單" };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; copy?: string; copied?: string; copyErr?: string }> };

// 後台：一次開課的設定、場次、報名名單與對帳
export default async function RunPage({ params, searchParams }: Props) {
  await requireStaff(true);
  const { id } = await params;
  const { edit, copy, copied, copyErr } = await searchParams;
  if (!isUuid(id)) notFound();
  const [d, settings, short, camp] = await Promise.all([
    loadRunDetail(id),
    getSettings(),
    shortLinksForRuns([id]),
    sbGet<{ id: string }[]>(`camp_programs?run_id=eq.${id}&select=id&limit=1`).catch(() => []),
  ]);
  if (!d) notFound();
  const { run, theme, slots, bookings } = d;
  const title = runTitle(run, theme);
  // 冬令營一次報名多梯次（2026-12-12）：同一次送出的報名共用查詢金鑰，找出它們在其他開課的報名，名單上標出來方便合併對帳
  type Mate = { token: string; code: string; amount: number; status: string; run_id: string; activity_runs: { title: string | null; activity_themes: { title: string } | null } | null };
  const tokens = [...new Set(bookings.map((b) => b.token))].filter((t) => /^[A-Za-z0-9_-]{20,64}$/.test(t));
  const mates = tokens.length
    ? await sbGet<Mate[]>(
        `activity_bookings?token=in.(${tokens.join(",")})&run_id=neq.${run.id}&select=token,code,amount,status,run_id,activity_runs(title,activity_themes(title))&order=created_at`,
      ).catch(() => [])
    : [];
  // 朋友介紹優惠碼（2026-12-14）：名單上標出介紹人
  const promoIds = [...new Set(bookings.map((b) => b.promo_code_id).filter((x): x is string => !!x && isUuid(x)))];
  const promos = promoIds.length
    ? await sbGet<{ id: string; code: string; referrer: string }[]>(`promo_codes?id=in.(${promoIds.join(",")})&select=id,code,referrer`).catch(() => [])
    : [];
  const promoOf = (id?: string | null) => promos.find((p) => p.id === id);
  const togetherOf = (token: string) =>
    mates
      .filter((m) => m.token === token)
      .map((m) => ({
        code: m.code,
        amount: m.amount,
        status: m.status,
        runId: m.run_id,
        title: m.activity_runs?.title?.trim() || m.activity_runs?.activity_themes?.title || "其他開課",
      }));
  // 舊 QR 碼沿用：這場結束後掃到會轉去哪一場；這場報名中時，同主題已結束開課的舊 QR 碼也會帶到這裡
  const isCamp = camp.length > 0;
  let forwardTo: { id: string; title: string } | null = null;
  let oldCodes: string[] = [];
  if (!isCamp && (run.status === "done" || run.status === "closed")) {
    const to = await forwardRunId(run.id);
    if (to !== run.id) {
      const r = (await sbGet<Run[]>(`activity_runs?id=eq.${to}&select=*`))[0];
      if (r) forwardTo = { id: r.id, title: runTitle(r, theme) };
    }
  } else if (!isCamp && run.status === "open" && (await openRunOfTheme(run.theme_id)) === run.id) {
    const ended = await sbGet<{ id: string }[]>(`activity_runs?theme_id=eq.${run.theme_id}&status=in.(done,closed)&select=id`);
    if (ended.length) oldCodes = [...(await shortLinksForRuns(ended.map((e) => e.id))).values()].map((l) => l.code);
  }
  const unitLabel = UNIT_LABEL[run.unit];
  // 複製成新的一場：顯示原本第一場的日期，讓老師對照要挪到哪一天
  const liveSlots = slots.filter((s) => s.state !== "cancelled");
  const firstStart = (liveSlots.length ? liveSlots : slots).flatMap((s) => s.times.map((t) => t.start)).sort()[0];
  const publicUrl = `${siteUrl()}/signup/${run.id}`;
  const queue = buildQueue([d, ...(await loadTogetherDetails(d))], settings).filter((q) => bookings.some((b) => q.ids.includes(b.id)));
  const paidTotal = bookings.filter((b) => b.status === "paid").reduce((s, b) => s + b.amount, 0);
  const toVerify = bookings.filter((b) => b.status === "pending" && b.pay_last5).length;
  const roster = slots
    .map((s) => {
      const list = bookings.filter((b) => b.slot_id === s.id && b.status === "paid").flatMap((b) => b.people.map((p) => `${p.name}${p.grade !== null ? `（${gradeLabel(p.grade)}）` : ""}`));
      return `${s.label}（${list.length}）\n${list.join("\n")}`;
    })
    .join("\n\n");

  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head">
        <h1>{title} <span className={`tag ${run.status === "open" ? "tag-green" : run.status === "draft" ? "tag-yellow" : "tag-gray"}`}>{RUN_STATUS_LABEL[run.status]}</span></h1>
        <div className="adm-actions">
          {run.status === "draft" && <ActBtn run={setRunStatus.bind(null, run.id, "open")} label="開放報名" className="btn btn-sm primary" ask="開放報名後官網就看得到，確定？" />}
          {run.status === "open" && <ActBtn run={setRunStatus.bind(null, run.id, "closed")} label="停止報名" ask="停止報名？官網會顯示目前沒有開放報名。" />}
          {run.status === "closed" && <ActBtn run={setRunStatus.bind(null, run.id, "open")} label="重新開放報名" />}
          {run.status !== "done" && run.status !== "draft" && <ActBtn run={setRunStatus.bind(null, run.id, "done")} label="活動已結束" ask="標記為已結束？" />}
          {run.status !== "draft" && <a className="btn btn-sm" href={`/signup/${run.id}`} target="_blank" rel="noopener noreferrer">看報名頁 ↗</a>}
        </div>
      </div>
      {copied === "1" && (
        <p className="notice ok">
          ✓ 已複製成新的草稿。請檢查標題、場次日期、海報與報名截止日，沒問題再按右上角「開放報名」。
        </p>
      )}
      {camp.length === 0 && (
        <details className="ev-details" id="copy" open={copy === "1" || !!copyErr}>
          <summary>📋 複製成新的一場（下個月再開一次）</summary>
          <form action={copyRun} className="adm-panel adm-inline-form">
            <input type="hidden" name="id" value={run.id} />
            <label>
              新的第一場日期 <input type="date" name="new_date" />
            </label>
            <button type="submit" className="btn btn-sm primary">複製</button>
            <span className="hint">
              會帶入標題、簡介、海報、方案金額、題目、退費辦法、朋友介紹折抵，以及每個場次的名稱、地點、名額
              {firstStart ? `；所有場次照原本的時段挪到新日期（原本第一場是 ${fmtTimes([{ start: firstStart, end: firstStart }]).split(" ")[0]}）` : ""}。
              不填日期的話場次時間留空，之後再填。報名名單不會帶過去，存成草稿，不會馬上公開。
            </span>
            {copyErr && <p className="notice err">{copyErr}</p>}
          </form>
        </details>
      )}
      <p className="hint">
        主題：{theme.title}・{WHO_LABEL[run.who]}・名額算「{unitLabel}」・{PAY_MODE_LABEL[run.pay_mode]}
        {run.prices.length > 0 && <>・{run.prices.map((p) => `${p.label} $${money(p.amount)}`).join("、")}</>}
      </p>
      <div className="adm-panel">
        <h2 className="sl-h">報名縮網址與 QR 碼（放海報、廣告、貼文）</h2>
        {run.status === "draft" && <p className="hint">還沒開放報名：可以先下載 QR 碼做海報，開放報名前掃到的人會看到「目前沒有開放報名」。</p>}
        <ShortLinkBox link={short.get(run.id)} name={title} />
        {forwardTo && (
          <p className="notice ok">
            這場已{run.status === "done" ? "結束" : "停止報名"}：現在掃這個 QR 碼，會自動帶到同主題正在報名的
            <Link href={`/admin/events/runs/${forwardTo.id}`} className="adm-inline">{forwardTo.title}</Link>，舊海報不用重印。
          </p>
        )}
        {oldCodes.length > 0 && (
          <p className="hint">
            舊海報上的 QR 碼（{oldCodes.map((c) => shortUrlText(c)).join("、")}）現在也會帶到這一場，可以繼續用。
          </p>
        )}
        <p className="hint">原本的長網址：<code>{publicUrl}</code></p>
      </div>
      {!settings.bank?.trim() && <p className="adm-warn">⚠ 還沒有填匯款資訊，家長報名後看不到匯款帳號。請到 <Link href="/admin/events/settings">活動報名設定</Link> 填寫。</p>}

      <div className="ev-stats">
        <div><span className="adm-count">{bookings.filter((b) => b.status === "paid").reduce((s, b) => s + b.seats, 0)}</span> {unitLabel}報名完成</div>
        <div><span className="adm-count">{bookings.filter((b) => ["pending", "registered"].includes(b.status)).length}</span> 筆待匯款{toVerify > 0 && <>（{toVerify} 筆已回填末五碼）</>}</div>
        <div><span className="adm-count">{bookings.filter((b) => b.status === "waitlist").length}</span> 筆候補</div>
        <div><span className="adm-count">${money(paidTotal)}</span> 已收款</div>
        <div><span className="adm-count">{queue.length}</span> 則私訊待傳 {queue.length > 0 && <Link href="/admin/events/messages" className="adm-inline">去傳 →</Link>}</div>
      </div>

      <details className="ev-details" open={edit === "1" || run.status === "draft"}>
        <summary>開課設定（方案、題目、退費辦法）</summary>
        <RunEditor run={run} defaultRefund={settings.refund ?? ""} save={saveRun} />
      </details>

      <h2 className="ph-h">場次</h2>
      <div className="ev-slots">
        {slots.map((s) => <SlotCard key={`${s.id}-${s.state}-${s.first_start}`} slot={s} used={s.used} paid={s.paid} waiting={s.waiting} unitLabel={unitLabel} />)}
      </div>
      <details className="ev-details" open={slots.length === 0}>
        <summary>＋ 新增場次</summary>
        <div className="adm-panel"><SlotEditor runId={run.id} save={saveSlot} /></div>
      </details>

      <div className="adm-head">
        <h2 className="ph-h">報名名單</h2>
        {bookings.some((b) => b.status === "paid") && <CopyButton text={roster} label="複製已報名參加者（做桌牌用）" />}
      </div>
      {bookings.length === 0 && <p className="adm-empty">還沒有人報名。</p>}
      {slots.map((s) => {
        const list = bookings.filter((b) => b.slot_id === s.id);
        if (list.length === 0) return null;
        const order = ["pending", "registered", "paid", "waitlist", "cancelled", "refunded"];
        list.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.created_at.localeCompare(b.created_at));
        return (
          <section key={s.id} className="ev-list-sec">
            <h3>{s.label}（{list.length} 筆）</h3>
            <ul className="ev-bookings">
              {list.map((b) => {
                const ctx = { booking: b, people: b.people, run, theme, slot: s, link: bookingLink(b.code, b.token) };
                const next = queue.filter((q) => q.ids.includes(b.id));
                const messages = [
                  ...next.map((q) => ({ key: `next-${q.kind}`, label: `建議：${q.title}`, kind: q.kind, text: q.text, ids: q.ids })),
                  ...TEMPLATE_KEYS.map((t) => ({ key: t.key, label: togetherOf(b.token).length > 0 ? `${t.label}（只有這一梯）` : t.label, kind: t.kind, ids: [b.id], text: buildMessage(t.key, settings, ctx) })),
                ];
                const { token: _t, people, notices, ...rest } = b;
                void _t;
                return (
                  <BookingRow
                    key={`${b.id}-${b.status}-${b.notices.length}-${b.admin_note ?? ""}`}
                    b={rest}
                    people={people}
                    notices={notices}
                    messages={messages}
                    refundHint={suggestRefund(b.amount, s.first_start)}
                    link={ctx.link}
                    together={togetherOf(b.token)}
                    promo={promoOf(b.promo_code_id)}
                  />
                );
              })}
            </ul>
          </section>
        );
      })}

      {bookings.length === 0 && (
        <p className="hint ev-danger-zone">
          <ActBtn run={deleteRun.bind(null, run.id)} label="刪除這次開課" className="adm-link danger" ask="刪除這次開課（含場次）？" />
        </p>
      )}
    </>
  );
}

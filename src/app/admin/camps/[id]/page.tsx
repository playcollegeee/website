import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/staff";
import { isUuid, sbGet } from "@/lib/supabase";
import { campType, fmtRange } from "@/lib/plans";
import { RUN_STATUS_LABEL } from "@/lib/eventTypes";
import {
  buildSchedule,
  earlyDaysLeft,
  fmtDays,
  fmtMd,
  isPending,
  lastDayOf,
  loadPrograms,
  menuVisible,
  SEASON_ICON,
  SEASON_LABEL,
  todayTw,
  PRICE_KEY_EARLY,
  PRICE_KEY_REGULAR,
  type CampSeason,
} from "@/lib/camps";
import { shortLinkForTarget, shortLinksForRuns } from "@/lib/shortLinks";
import ShortLinkBox from "../../ShortLinkBox";
import ActBtn from "../../events/ActBtn";
import { addProgram, deleteSeason, setSeasonStatus } from "../actions";
import SeasonForm from "./SeasonForm";
import PlanImport from "./PlanImport";
import ProgramEditor from "./ProgramEditor";
import PhotoManager from "./PhotoManager";
import PosterField from "./PosterField";

export const metadata = { title: "冬夏令營頁面" };

type PlanOpt = { id: string; title: string; theme: string | null; start_date: string | null; end_date: string | null };

export default async function CampSeasonPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff(true);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const s = (await sbGet<CampSeason[]>(`camp_seasons?id=eq.${id}&select=*`))[0];
  if (!s) notFound();
  const [bundles, plans, linked] = await Promise.all([
    loadPrograms(s.id, false),
    sbGet<PlanOpt[]>("plans?kind=eq.camp&select=id,title,theme,start_date,end_date&order=start_date.desc.nullslast&limit=60"),
    sbGet<{ plan_id: string; season_id: string }[]>("camp_programs?plan_id=not.is.null&select=plan_id,season_id"),
  ]);
  const [links, seasonLink] = await Promise.all([
    shortLinksForRuns(bundles.map((b) => b.run?.id).filter((x): x is string => !!x)),
    shortLinkForTarget(`/camp/${s.slug}`),
  ]);
  const usedPlans = new Set(linked.map((l) => l.plan_id));
  // 可以帶入的：同年、同類（5～9 月開始算夏令營），還沒帶入過的營隊規劃
  const candidates = plans
    .filter((p) => !usedPlans.has(p.id) && p.start_date && p.start_date.startsWith(String(s.year)) && campType(p.start_date) === SEASON_LABEL[s.season])
    .sort((a, b) => (a.start_date ?? "").localeCompare(b.start_date ?? ""));
  const today = todayTw();
  const last = lastDayOf(bundles.filter((b) => b.program.published));
  const shown = menuVisible(s, last, today);
  const early = earlyDaysLeft(s, today);
  const pendingFaq = s.faq.filter((f) => isPending(f.a)).length + (isPending(s.pickup) ? 1 : 0);
  const notOpen = bundles.filter((b) => b.program.published && b.run?.status !== "open").length;
  // 報名總覽（2026-12-03 使用者要求）：每一梯的報名、待匯款、待對帳、候補，一頁看完
  const runIds = bundles.map((b) => b.run?.id).filter((x): x is string => !!x);
  const bookings = runIds.length
    ? await sbGet<{ run_id: string; status: string; seats: number; amount: number; pay_last5: string | null }[]>(
        `activity_bookings?run_id=in.(${runIds.join(",")})&status=in.(registered,pending,paid,waitlist)&select=run_id,status,seats,amount,pay_last5&limit=5000`,
      )
    : [];
  const stats = bundles.flatMap((b) => {
    if (!b.run) return [];
    const mine = bookings.filter((x) => x.run_id === b.run!.id);
    return [
      {
        id: b.program.id,
        title: b.program.title,
        href: `/admin/events/runs/${b.run.id}`,
        capacity: b.slots.reduce((n, x) => n + x.capacity, 0),
        paid: mine.filter((x) => x.status === "paid").reduce((n, x) => n + x.seats, 0),
        unpaid: mine.filter((x) => x.status === "pending" || x.status === "registered").length,
        verify: mine.filter((x) => x.status === "pending" && x.pay_last5).length,
        waitlist: mine.filter((x) => x.status === "waitlist").length,
        income: mine.filter((x) => x.status === "paid").reduce((n, x) => n + x.amount, 0),
      },
    ];
  });

  return (
    <>
      <p className="hint"><Link href="/admin/camps">← 冬夏令營頁面</Link></p>
      <div className="adm-head">
        <h1>{SEASON_ICON[s.season]} {s.title}</h1>
        <div className="adm-actions">
          <Link className="btn btn-sm" href={`/camp/${s.slug}`} target="_blank">
            {s.status === "published" ? "看官網頁面 ↗" : "預覽（只有老師看得到）↗"}
          </Link>
          {s.status === "published" ? (
            <ActBtn run={setSeasonStatus.bind(null, s.id, "draft")} label="改回草稿" ask="改回草稿後官網就看不到這一季，確定嗎？" />
          ) : (
            <ActBtn run={setSeasonStatus.bind(null, s.id, "published")} label="🚀 發布到官網" className="btn btn-sm primary" />
          )}
        </div>
      </div>

      <div className="cmp-status">
        <span className={`tag ${s.status === "published" ? "tag-green" : ""}`}>{s.status === "published" ? "已發布" : "草稿"}</span>
        <span>
          頂端選單：{shown ? <strong>顯示中</strong> : "未顯示"}
          {s.menu_mode === "auto" && s.promo_from && !shown && today < s.promo_from && `（${fmtMd(s.promo_from)} 起自動出現）`}
          {s.menu_mode === "auto" && last && `，${fmtMd(last)} 後自動收起`}
        </span>
        {early !== null && <span>早鳥倒數 {early} 天</span>}
      </div>
      {s.status !== "published" && <p className="adm-warn">目前是草稿，官網看不到。內容準備好後按右上角「發布到官網」。</p>}
      {pendingFaq > 0 && <p className="adm-warn">⚠ 有 {pendingFaq} 個項目還寫著【待填】（例如午餐、接送），填好才會出現在官網。</p>}
      {notOpen > 0 && (
        <p className="adm-warn">
          ⚠ 有 {notOpen} 個營隊還沒開放報名，官網會顯示「即將開放報名」。在下面每個營隊填好正常價格與早鳥價，再按「到活動報名開放」。
        </p>
      )}

      {stats.length > 0 && (
        <>
          <h2 className="ph-h">📊 報名總覽</h2>
          <div className="adm-panel cmp-stats-wrap">
            <table className="cmp-stats">
              <thead>
                <tr><th>營隊</th><th>報名完成</th><th>待匯款</th><th>待對帳</th><th>候補</th><th>已收款</th><th></th></tr>
              </thead>
              <tbody>
                {stats.map((x) => (
                  <tr key={x.id}>
                    <th scope="row">{x.title}</th>
                    <td><b>{x.paid}</b> / {x.capacity} 人</td>
                    <td>{x.unpaid} 筆</td>
                    <td>{x.verify > 0 ? <span className="tag tag-red">{x.verify} 筆</span> : "—"}</td>
                    <td>{x.waitlist > 0 ? `${x.waitlist} 筆` : "—"}</td>
                    <td>${x.income.toLocaleString("en-US")}</td>
                    <td><Link href={x.href} className="adm-inline">看名單、對帳 →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">「待對帳」是家長已回填帳號末五碼、等老師確認入帳的報名。</p>
          </div>
        </>
      )}

      <h2 className="ph-h">總海報</h2>
      <div className="adm-panel">
        <PosterField kind="season" id={s.id} poster={s.poster ?? null} label="這一季的總海報" />
      </div>

      <h2 className="ph-h">營隊（{bundles.length}）</h2>
      <PlanImport
        seasonId={s.id}
        plans={candidates.map((p) => ({ id: p.id, label: `${p.theme || p.title}`, sub: `${p.title}｜${fmtRange(p.start_date, p.end_date)}` }))}
      />
      <div className="cmp-programs">
        {bundles.map((b, i) => {
          const sched = buildSchedule({ ...b, program: { ...b.program, day_overrides: {} } });
          return (
            <ProgramEditor
              key={b.program.id}
              program={b.program}
              isFirst={i === 0}
              isLast={i === bundles.length - 1}
              planOptions={plans
                .filter((p) => !usedPlans.has(p.id) || p.id === b.program.plan_id)
                .map((p) => ({ id: p.id, label: `${p.theme || p.title}（${p.title}，${fmtRange(p.start_date, p.end_date)}）` }))}
              planLink={b.plan ? { href: `/admin/plans/${b.plan.id}`, label: `${b.plan.title}｜${fmtRange(b.plan.start_date, b.plan.end_date)}` } : null}
              schedule={sched}
              signup={
                b.run
                  ? {
                      href: `/admin/events/runs/${b.run.id}`,
                      status: RUN_STATUS_LABEL[b.run.status],
                      open: b.run.status === "open",
                      priced: b.run.prices.some((x) => x.key === PRICE_KEY_REGULAR && x.amount > 0),
                      seats: b.slots.map((x) => `${x.label}：${x.used}/${x.capacity} 人`).join("；"),
                    }
                  : null
              }
              daysText={fmtDays(b.days)}
              price={{
                regular: b.run?.prices.find((x) => x.key === PRICE_KEY_REGULAR)?.amount ?? null,
                early: b.run?.prices.find((x) => x.key === PRICE_KEY_EARLY)?.amount ?? null,
              }}
              earlyUntil={s.early_until}
            />
          );
        })}
      </div>
      <p>
        <ActBtn run={addProgram.bind(null, s.id)} label="＋ 手動新增營隊（不從課程規劃帶入）" />
      </p>

      <h2 className="ph-h">縮網址與 QR 碼（做海報用）</h2>
      <div className="adm-panel">
        <h3 className="sl-h">這一季的營隊頁（放總海報）</h3>
        <ShortLinkBox link={seasonLink} name={s.title} />
      </div>
      <div className="sl-list">
        {bundles.map((b) => (
          <div key={b.program.id} className="adm-panel sl-item">
            <div className="sl-item-head">
              <strong>{b.program.title}</strong>
              <span className="hint">梯次報名頁</span>
            </div>
            {b.run ? <ShortLinkBox link={links.get(b.run.id)} name={b.program.title} compact /> : <p className="hint">這個營隊還沒有連到報名，先「從課程規劃帶入」或到活動報名開課。</p>}
          </div>
        ))}
      </div>

      <h2 className="ph-h">頁面內容與設定</h2>
      <SeasonForm season={s} programCovers={bundles.filter((b) => b.program.published && b.program.cover_url).length} />

      <h2 className="ph-h">營隊照片（{s.photos.length}）</h2>
      <p className="hint">放上以前營隊的照片（已取得家長同意、不拍正臉或已打碼），會出現在官網「創作現場」。</p>
      <PhotoManager seasonId={s.id} photos={s.photos} />

      <h2 className="ph-h">刪除這一季</h2>
      <p className="hint">要先刪掉所有營隊才能刪除。報名資料在「活動報名」，不會一起刪。</p>
      <ActBtn run={deleteSeason.bind(null, s.id)} label="刪除這一季" className="adm-link danger" ask="確定刪除這一季的營隊頁面嗎？" confirmLabel="確定刪除" />
    </>
  );
}

import Link from "next/link";
import { requireExpenseReviewer } from "@/lib/staff";
import { sbGet, sbSignUrls } from "@/lib/supabase";
import { fmtDateTime, ymd } from "@/lib/admin";
import {
  monthLabel, ntd, RECEIPT_BUCKET, STATUS_LABEL, STATUS_TAG,
  type ExpenseCategory, type ExpenseClaim,
} from "@/lib/expenses";
import { payClaims, reviewClaim, togglePaper, unpayClaim } from "../actions";
import ConfirmAction from "../ConfirmAction";

export const metadata = { title: "報帳審核" };

type Teacher = { id: string; name: string; nickname: string | null };
const TABS = [
  { key: "pending", label: "待審核" },
  { key: "approved", label: "待付款" },
  { key: "paid", label: "已付款" },
  { key: "paper", label: "紙本未收" },
  { key: "returned", label: "退回中" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// 後台：報帳審核（管理員、行政；2026-12-17，migration 0037）
// 核准 → 待付款（依老師加總）→ 發薪時勾選標記「已付款（併 X 月薪資）」→ 月報匯出給會計
export default async function ExpenseReviewPage({ searchParams }: { searchParams: Promise<{ tab?: string; m?: string }> }) {
  await requireExpenseReviewer();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "pending";
  const thisMonth = ymd().slice(0, 7);
  const month = sp.m && MONTH.test(sp.m) ? sp.m : thisMonth;

  const [cats, teachers, open, paid] = await Promise.all([
    sbGet<ExpenseCategory[]>("expense_categories?select=*&order=sort,name").catch(() => null),
    sbGet<Teacher[]>("teachers?select=id,name,nickname"),
    sbGet<ExpenseClaim[]>("expense_claims?status=in.(submitted,approved,returned)&select=*&order=spent_on,created_at&limit=1000").catch(() => null),
    sbGet<ExpenseClaim[]>(
      tab === "paper"
        ? "expense_claims?has_paper=eq.true&paper_received_at=is.null&status=in.(submitted,approved,paid)&select=*&order=spent_on&limit=1000"
        : `expense_claims?status=eq.paid&payroll_month=eq.${month}&select=*&order=teacher_id,spent_on&limit=1000`,
    ).catch(() => null),
  ]);
  if (!cats || !open || !paid) {
    return (
      <>
        <div className="adm-head"><h1>報帳審核</h1></div>
        <p className="adm-warn">報帳功能的資料庫還沒建立（migration 0037），請執行後再試。</p>
      </>
    );
  }
  const who = new Map(teachers.map((t) => [t.id, t.nickname ?? t.name]));
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const pending = open.filter((c) => c.status === "submitted");
  const approved = open.filter((c) => c.status === "approved");
  const returned = open.filter((c) => c.status === "returned");
  const list = tab === "pending" ? pending : tab === "approved" ? approved : tab === "returned" ? returned : paid;

  // 同一張發票號碼報了兩次以上（撤回的不算）
  const invoices = list.map((c) => c.invoice_no).filter((x): x is string => !!x);
  const dupRows = invoices.length
    ? await sbGet<{ id: string; invoice_no: string }[]>(`expense_claims?invoice_no=in.(${[...new Set(invoices)].join(",")})&status=neq.withdrawn&select=id,invoice_no`).catch(() => [])
    : [];
  const dupCount = new Map<string, number>();
  for (const r of dupRows) dupCount.set(r.invoice_no, (dupCount.get(r.invoice_no) ?? 0) + 1);

  const urls = await sbSignUrls(RECEIPT_BUCKET, list.map((c) => c.receipt_path).filter((p): p is string => !!p));
  const total = (xs: ExpenseClaim[]) => xs.reduce((n, c) => n + c.amount, 0);
  const byTeacher = (xs: ExpenseClaim[]) => {
    const m = new Map<string, ExpenseClaim[]>();
    for (const c of xs) m.set(c.teacher_id, [...(m.get(c.teacher_id) ?? []), c]);
    return [...m.entries()].sort((a, b) => (who.get(a[0]) ?? "").localeCompare(who.get(b[0]) ?? "", "zh-TW"));
  };
  const count: Record<Tab, number | null> = { pending: pending.length, approved: approved.length, returned: returned.length, paid: null, paper: tab === "paper" ? paid.length : null };

  const Info = ({ c }: { c: ExpenseClaim }) => {
    const url = c.receipt_path ? urls.get(c.receipt_path) : null;
    const isImg = c.receipt_mime?.startsWith("image/");
    return (
      <div className="exp-card-main">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="exp-card-img" aria-label="看收據大圖">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {isImg ? <img src={url} alt="收據" loading="lazy" /> : <span>📕 PDF</span>}
          </a>
        ) : (
          <span className="exp-card-img"><span>沒有收據</span></span>
        )}
        <div>
          <p className="exp-card-head">
            <b className="exp-amt">${ntd(c.amount)}</b>
            <span>{who.get(c.teacher_id) ?? "（已刪除的老師）"}</span>
            <span className={`tag ${STATUS_TAG[c.status]}`}>{STATUS_LABEL[c.status]}</span>
            {c.invoice_no && (dupCount.get(c.invoice_no) ?? 0) > 1 && <span className="tag tag-red">⚠ 發票號碼重複</span>}
          </p>
          <p>{c.spent_on}・{c.vendor}{c.category_id ? `・${catName.get(c.category_id) ?? ""}` : ""}</p>
          <p>{c.purpose}</p>
          <p className="hint">
            {c.invoice_no ? `發票 ${c.invoice_no}` : "沒有發票號碼"}・{c.buyer_tax_id ? `統編 ${c.buyer_tax_id}` : "沒有統編"}・
            {c.has_paper ? (c.paper_received_at ? "紙本已收" : "紙本未收") : "沒有紙本"}
            {c.note ? `・備註：${c.note}` : ""}
          </p>
          {c.review_note && <p className="hint">審核備註：{c.review_note}</p>}
          <p className="hint">送出 {fmtDateTime(c.created_at)}</p>
        </div>
      </div>
    );
  };

  const PaperBtn = ({ c }: { c: ExpenseClaim }) =>
    c.has_paper ? (
      <form action={togglePaper}>
        <input type="hidden" name="id" value={c.id} />
        <button className="btn btn-sm" type="submit">{c.paper_received_at ? "↩ 取消已收正本" : "📮 正本已收"}</button>
      </form>
    ) : null;

  return (
    <>
      <p className="hint"><Link href="/admin/expenses">← 我的報帳</Link></p>
      <div className="adm-head">
        <h1>報帳審核</h1>
      </div>
      <nav className="exp-tabs" aria-label="報帳狀態">
        {TABS.map((t) => (
          <Link key={t.key} href={`/admin/expenses/review?tab=${t.key}${t.key === "paid" ? `&m=${month}` : ""}`} className={tab === t.key ? "on" : ""} aria-current={tab === t.key ? "page" : undefined}>
            {t.label}
            {count[t.key] ? <span className="exp-count">{count[t.key]}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === "pending" && (
        <section className="adm-panel">
          <h2>待審核（{pending.length} 筆，${ntd(total(pending))}）</h2>
          {pending.length === 0 ? <p className="adm-empty">沒有待審核的報帳 🎉</p> : (
            <div className="exp-cards">
              {pending.map((c) => (
                <article key={c.id} className="exp-card">
                  <Info c={c} />
                  <div className="exp-card-actions">
                    <form action={reviewClaim}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="decision" value="approve" />
                      <button className="btn btn-sm primary" type="submit">✓ 核准</button>
                    </form>
                    <details className="exp-return">
                      <summary className="btn btn-sm">退回補件</summary>
                      <form action={reviewClaim} className="ev-form">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="decision" value="return" />
                        <label>
                          退回原因（老師會看到）
                          <input name="review_note" required maxLength={500} placeholder="例：收據看不清楚金額，請重拍" />
                        </label>
                        <button className="btn btn-sm danger" type="submit">確定退回</button>
                      </form>
                    </details>
                    <PaperBtn c={c} />
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "approved" && (
        <section className="adm-panel">
          <h2>已核准，待付款（{approved.length} 筆，${ntd(total(approved))}）</h2>
          <p className="hint">發薪時把這些金額加進薪水一起轉帳，然後勾選、按「標記已付款」。</p>
          {approved.length === 0 ? <p className="adm-empty">沒有待付款的報帳。</p> : (
            <form action={payClaims} className="exp-pay">
              {byTeacher(approved).map(([tid, xs]) => (
                <fieldset key={tid} className="exp-group">
                  <legend>{who.get(tid) ?? "（已刪除的老師）"}・{xs.length} 筆・合計 <b>${ntd(total(xs))}</b></legend>
                  {xs.map((c) => (
                    <div key={c.id} className="exp-card exp-card-pick">
                      <label className="exp-pick"><input type="checkbox" name="ids" value={c.id} defaultChecked aria-label={`${c.vendor} $${ntd(c.amount)}`} /></label>
                      <Info c={c} />
                    </div>
                  ))}
                </fieldset>
              ))}
              <div className="exp-pay-bar">
                <label>
                  併入哪個月的薪水
                  <input type="month" name="payroll_month" defaultValue={thisMonth} required />
                </label>
                <button className="btn primary" type="submit">💰 勾選的標記已付款</button>
              </div>
            </form>
          )}
          {approved.length > 0 && (
            <details className="pc-adv">
              <summary>要退回已核准的報帳？</summary>
              {approved.map((c) => (
                <form key={c.id} action={reviewClaim} className="ev-form exp-inline">
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="decision" value="return" />
                  <span>{who.get(c.teacher_id)}・{c.vendor}・${ntd(c.amount)}</span>
                  <input name="review_note" required maxLength={500} placeholder="退回原因" aria-label="退回原因" />
                  <button className="btn btn-sm danger" type="submit">退回</button>
                </form>
              ))}
            </details>
          )}
        </section>
      )}

      {tab === "paid" && (
        <section className="adm-panel">
          <div className="exp-month">
            <form method="get" className="exp-month-form">
              <input type="hidden" name="tab" value="paid" />
              <label>
                薪資月份
                <input type="month" name="m" defaultValue={month} />
              </label>
              <button className="btn btn-sm" type="submit">查看</button>
            </form>
            <a className="btn btn-sm" href={`/admin/expenses/export?m=${month}&by=payroll`}>⬇ 匯出 {monthLabel(month)}薪資報帳（Excel 可開）</a>
            <a className="btn btn-sm" href={`/admin/expenses/export?m=${month}&by=spent`}>⬇ 匯出 {monthLabel(month)}消費的報帳</a>
          </div>
          <h2>{monthLabel(month)}薪資併付（{paid.length} 筆，${ntd(total(paid))}）</h2>
          {paid.length === 0 ? <p className="adm-empty">這個月沒有已付款的報帳。</p> : (
            byTeacher(paid).map(([tid, xs]) => (
              <fieldset key={tid} className="exp-group">
                <legend>{who.get(tid) ?? "（已刪除的老師）"}・{xs.length} 筆・合計 <b>${ntd(total(xs))}</b></legend>
                {xs.map((c) => (
                  <div key={c.id} className="exp-card">
                    <Info c={c} />
                    <div className="exp-card-actions">
                      <PaperBtn c={c} />
                      <ConfirmAction action={unpayClaim} id={c.id} label="取消已付款" message="改回「已核准，待付款」？" confirmLabel="取消已付款" />
                    </div>
                  </div>
                ))}
              </fieldset>
            ))
          )}
        </section>
      )}

      {tab === "paper" && (
        <section className="adm-panel">
          <h2>紙本正本還沒收到（{paid.length} 筆）</h2>
          <p className="hint">收到老師交來的收據正本後按「正本已收」。會計憑證要保存，照片只是輔助。</p>
          {paid.length === 0 ? <p className="adm-empty">紙本都收齊了。</p> : (
            <div className="exp-cards">
              {paid.map((c) => (
                <article key={c.id} className="exp-card">
                  <Info c={c} />
                  <div className="exp-card-actions"><PaperBtn c={c} /></div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "returned" && (
        <section className="adm-panel">
          <h2>退回中，等老師補件（{returned.length} 筆）</h2>
          {returned.length === 0 ? <p className="adm-empty">沒有退回中的報帳。</p> : (
            <div className="exp-cards">
              {returned.map((c) => (
                <article key={c.id} className="exp-card"><Info c={c} /></article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

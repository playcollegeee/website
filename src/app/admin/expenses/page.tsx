import Link from "next/link";
import { canReviewExpenses, requireStaff } from "@/lib/staff";
import { sbGet, sbSignUrls } from "@/lib/supabase";
import { fmtDateTime } from "@/lib/admin";
import {
  EVENT_LABEL, monthLabel, ntd, RECEIPT_BUCKET, STATUS_LABEL, STATUS_TAG,
  type ExpenseCategory, type ExpenseClaim, type ExpenseEvent,
} from "@/lib/expenses";
import { aiConfigured } from "@/lib/ai";
import { saveClaim, withdrawClaim } from "./actions";
import ExpenseForm from "./ExpenseForm";
import ConfirmAction from "./ConfirmAction";

export const metadata = { title: "我的報帳" };

// 後台：我的報帳（2026-12-17，migration 0037）
// 老師拍收據報帳 → 管理員或行政審核 → 核准後併入當月薪水統一轉帳
export default async function MyExpensesPage() {
  const me = await requireStaff();
  const aiReady = aiConfigured(); // 沒設定 AI 金鑰時不顯示 AI 讀收據
  const [cats, claims] = await Promise.all([
    sbGet<ExpenseCategory[]>("expense_categories?select=*&order=sort,name").catch(() => null),
    sbGet<ExpenseClaim[]>(`expense_claims?teacher_id=eq.${me.id}&select=*&order=created_at.desc&limit=200`).catch(() => null),
  ]);
  if (!cats || !claims) {
    return (
      <>
        <div className="adm-head"><h1>我的報帳</h1></div>
        <p className="adm-warn">報帳功能的資料庫還沒建立（migration 0037），請管理員執行後再試。</p>
      </>
    );
  }
  const ids = claims.map((c) => c.id);
  const [events, urls] = await Promise.all([
    ids.length
      ? sbGet<ExpenseEvent[]>(`expense_claim_events?claim_id=in.(${ids.join(",")})&select=*&order=created_at`).catch(() => [] as ExpenseEvent[])
      : Promise.resolve([] as ExpenseEvent[]),
    sbSignUrls(RECEIPT_BUCKET, claims.map((c) => c.receipt_path).filter((p): p is string => !!p)),
  ]);
  const catName = new Map(cats.map((c) => [c.id, c.name]));
  const sum = (s: ExpenseClaim["status"][]) => claims.filter((c) => s.includes(c.status)).reduce((n, c) => n + c.amount, 0);
  const returned = claims.filter((c) => c.status === "returned");
  const paperDue = claims.filter((c) => c.has_paper && !c.paper_received_at && c.status !== "withdrawn" && c.status !== "returned");

  return (
    <>
      <div className="adm-head">
        <h1>我的報帳</h1>
        {canReviewExpenses(me) && <Link className="btn btn-sm" href="/admin/expenses/review">報帳審核 →</Link>}
      </div>
      <p className="hint">幫玩學院墊錢買的東西，拍收據在這裡報帳。核准後會<b>併入當月薪水一起轉帳</b>。公司報帳的發票請打玩學院統編，不要存在手機載具裡。</p>

      <div className="exp-stats">
        <div><small>待審核</small><b>${ntd(sum(["submitted"]))}</b></div>
        <div><small>已核准，待付款</small><b>${ntd(sum(["approved"]))}</b></div>
        <div><small>已付款（全部）</small><b>${ntd(sum(["paid"]))}</b></div>
      </div>
      {returned.length > 0 && <p className="adm-warn">⚠ 有 {returned.length} 筆被退回，請看下方原因、補件後重新送出。</p>}
      {paperDue.length > 0 && <p className="hint">📮 還有 {paperDue.length} 張紙本收據沒交，請把正本交給管理員或行政。</p>}

      <section className="adm-panel">
        <h2>新增報帳</h2>
        <ExpenseForm categories={cats} save={saveClaim} aiReady={aiReady} />
      </section>

      <section className="adm-panel">
        <h2>我的報帳紀錄（{claims.length}）</h2>
        {claims.length === 0 ? (
          <p className="adm-empty">還沒有報帳紀錄。</p>
        ) : (
          <div className="exp-list">
            {claims.map((c) => {
              const url = c.receipt_path ? urls.get(c.receipt_path) : null;
              const editable = c.status === "submitted" || c.status === "returned";
              const ev = events.filter((e) => e.claim_id === c.id);
              return (
                <details key={c.id} className={`exp-item ${c.status}`} open={c.status === "returned"}>
                  <summary>
                    <span className="exp-date">{c.spent_on}</span>
                    <b className="exp-amt">${ntd(c.amount)}</b>
                    <span className="exp-vendor">{c.vendor}</span>
                    <span className="exp-purpose">{c.purpose}</span>
                    <span className={`tag ${STATUS_TAG[c.status]}`}>
                      {STATUS_LABEL[c.status]}
                      {c.status === "paid" && c.payroll_month ? `（併 ${monthLabel(c.payroll_month)}薪資）` : ""}
                    </span>
                  </summary>
                  <div className="exp-body">
                    <p className="hint">
                      {c.category_id ? `${catName.get(c.category_id) ?? ""}・` : ""}
                      {c.invoice_no ? `發票 ${c.invoice_no}・` : ""}
                      {c.buyer_tax_id ? `統編 ${c.buyer_tax_id}・` : ""}
                      {c.has_paper ? (c.paper_received_at ? "紙本已交" : "紙本還沒交") : "沒有紙本"}
                      {url && <> ・<a href={url} target="_blank" rel="noreferrer">看收據</a></>}
                    </p>
                    {c.review_note && c.status !== "returned" && <p className="hint">審核備註：{c.review_note}</p>}
                    {editable && <ExpenseForm value={c} categories={cats} save={saveClaim} receiptUrl={url} aiReady={aiReady} />}
                    {editable && (
                      <p><ConfirmAction action={withdrawClaim} id={c.id} label="撤回這筆報帳" message="撤回後就不會審核，確定嗎？" confirmLabel="撤回" /></p>
                    )}
                    {ev.length > 0 && (
                      <ol className="exp-timeline">
                        {ev.map((e) => (
                          <li key={e.id}>
                            <small>{fmtDateTime(e.created_at)}</small> {EVENT_LABEL[e.action] ?? e.action}
                            {e.note ? `：${e.note}` : ""}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

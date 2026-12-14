import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";
import { money, RUN_STATUS_LABEL, runTitle, type Run, type Theme } from "@/lib/eventTypes";
import type { PromoCode } from "@/lib/promo";
import { fmtDate } from "@/lib/admin";
import { savePromo, saveRunPromoAmounts } from "./actions";
import PromoForm from "./PromoForm";
import RunAmounts, { type RunAmountRow } from "./RunAmounts";

export const metadata = { title: "朋友介紹優惠碼" };

type UseRow = { code: string; token: string; seats: number; promo_discount: number; status: string; run_id: string; promo_code_id: string; created_at: string; contact_name: string };
type RunRow = Pick<Run, "id" | "theme_id" | "title" | "status" | "prices"> & { promo_amount: number | null };

// 後台：朋友介紹優惠碼（2026-12-14，migration 0036）
// 一位朋友一組碼；折多少看課程（各課程自己設定，使用者：不同的課程優惠要不同）
export default async function PromosPage() {
  await requireStaff(true);
  const [codes, runs, themes, camps, uses] = await Promise.all([
    sbGet<PromoCode[]>("promo_codes?select=*&order=created_at.desc").catch(() => [] as PromoCode[]),
    sbGet<RunRow[]>("activity_runs?status=neq.done&select=id,theme_id,title,status,prices,promo_amount&order=created_at.desc&limit=200"),
    sbGet<Pick<Theme, "id" | "title">[]>("activity_themes?select=id,title"),
    sbGet<{ title: string; run_id: string }[]>("camp_programs?run_id=not.is.null&select=title,run_id"),
    sbGet<UseRow[]>(
      "activity_bookings?promo_code_id=not.is.null&select=code,token,seats,promo_discount,status,run_id,promo_code_id,created_at,contact_name&order=created_at.desc&limit=1000",
    ).catch(() => [] as UseRow[]),
  ]);
  const tm = new Map(themes.map((t) => [t.id, t]));
  const campOf = new Map(camps.map((c) => [c.run_id, c.title]));
  const titleOf = (id: string) => {
    const r = runs.find((x) => x.id === id);
    const t = r ? tm.get(r.theme_id) : undefined;
    return campOf.get(id) ?? (r && t ? runTitle(r, t) : "（已結束的活動）");
  };
  const order: Run["status"][] = ["open", "draft", "closed"];
  const rows: RunAmountRow[] = runs
    .filter((r) => tm.has(r.theme_id))
    .sort((a, b) => Number(campOf.has(b.id)) - Number(campOf.has(a.id)) || order.indexOf(a.status) - order.indexOf(b.status))
    .map((r) => ({
      id: r.id,
      title: campOf.get(r.id) ?? runTitle(r, tm.get(r.theme_id)!),
      group: campOf.has(r.id) ? "冬夏令營梯次" : "活動與工作坊",
      status: RUN_STATUS_LABEL[r.status],
      priceText: (r.prices ?? []).filter((p) => p.amount > 0).map((p) => `${p.label} $${money(p.amount)}`).join("、"),
      amount: r.promo_amount ?? 0,
    }));
  const live = uses.filter((u) => u.status !== "cancelled" && u.status !== "refunded");
  const statOf = (id: string) => {
    const mine = live.filter((u) => u.promo_code_id === id);
    return {
      times: new Set(mine.map((u) => u.token)).size,
      people: mine.reduce((n, u) => n + u.seats, 0),
      off: mine.reduce((n, u) => n + u.promo_discount, 0),
      list: uses.filter((u) => u.promo_code_id === id),
    };
  };
  const noAmount = rows.length > 0 && rows.every((r) => r.amount === 0);

  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head">
        <h1>朋友介紹優惠碼</h1>
      </div>
      <p className="hint">
        一位朋友一組碼，朋友把碼傳給認識的家長，家長在報名表按「有朋友介紹的優惠碼？」填入就會折抵；也可以分享帶碼的報名連結（網址後面加 <code>?promo=代碼</code>），打開就自動套用。
        每個課程折多少在下方「各課程的朋友介紹優惠」設定。折扣金額不會出現在公開頁面，只有輸入正確的碼才看得到。
      </p>
      {noAmount && <p className="adm-warn">⚠ 還沒有任何課程設定朋友介紹折扣，家長套用優惠碼只會記下介紹人、不會折錢。</p>}

      <section className="adm-panel">
        <h2>新增優惠碼</h2>
        <PromoForm save={savePromo} />
      </section>

      <section className="adm-panel">
        <h2>優惠碼（{codes.length}）</h2>
        {codes.length === 0 ? (
          <p className="adm-empty">還沒有優惠碼。</p>
        ) : (
          <div className="pc-list">
            {codes.map((c) => {
              const st = statOf(c.id);
              const period = c.starts_on || c.ends_on ? `${c.starts_on ?? "不限"}～${c.ends_on ?? "不限"}` : "";
              return (
                <details key={c.id} className="pc-item">
                  <summary>
                    <b className="pc-code">{c.code}</b>
                    <span>{c.referrer}</span>
                    <span className={`tag ${c.active ? "tag-green" : "tag-gray"}`}>{c.active ? "啟用" : "停用"}</span>
                    {c.stackable && <span className="tag tag-yellow">可併用</span>}
                    {period && <small>{period}</small>}
                    <span className="pc-stat">
                      已用 {st.times}
                      {c.max_uses ? `／${c.max_uses}` : ""} 次・{st.people} 位・折 ${money(st.off)}
                    </span>
                  </summary>
                  <PromoForm value={c} save={savePromo} />
                  {st.list.length > 0 && (
                    <table className="adm-table pc-uses">
                      <thead>
                        <tr><th>報名日</th><th>報名編號</th><th>課程</th><th>聯絡人</th><th>人數</th><th>折抵</th></tr>
                      </thead>
                      <tbody>
                        {st.list.map((u) => (
                          <tr key={u.code} className={u.status === "cancelled" || u.status === "refunded" ? "pc-void" : ""}>
                            <td>{fmtDate(u.created_at)}</td>
                            <td><Link href={`/admin/events/runs/${u.run_id}`}>{u.code}</Link></td>
                            <td>{titleOf(u.run_id)}</td>
                            <td>{u.contact_name}</td>
                            <td>{u.seats}</td>
                            <td>{u.promo_discount > 0 ? `−$${money(u.promo_discount)}` : <small>只記介紹人</small>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section className="adm-panel">
        <h2>各課程的朋友介紹優惠</h2>
        <p className="hint">每位參加者折多少錢，空白或 0＝這個課程不折（仍會記下介紹人）。不能併用的碼遇到早鳥價或多梯優惠也不折。已結束的活動不列。</p>
        {rows.length === 0 ? <p className="adm-empty">目前沒有開課。</p> : <RunAmounts rows={rows} save={saveRunPromoAmounts} />}
      </section>
    </>
  );
}

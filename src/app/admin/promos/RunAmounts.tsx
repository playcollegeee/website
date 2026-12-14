"use client";

import { useState, useTransition } from "react";
import type { PromoResult } from "./actions";

export type RunAmountRow = { id: string; title: string; group: string; status: string; priceText: string; amount: number };

// 後台：各課程的朋友介紹優惠（每位折多少；0＝這個課程不折）
export default function RunAmounts({ rows, save }: { rows: RunAmountRow[]; save: (fd: FormData) => Promise<PromoResult> }) {
  const [msg, setMsg] = useState<PromoResult | null>(null);
  const [busy, start] = useTransition();
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <form
      className="ev-form"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => setMsg(await save(fd)));
      }}
    >
      {groups.map((g) => (
        <div key={g} className="pc-runs">
          <h3>{g}</h3>
          <table className="adm-table">
            <thead>
              <tr>
                <th>課程</th>
                <th>目前報名價格</th>
                <th>朋友介紹每位折</th>
              </tr>
            </thead>
            <tbody>
              {rows.filter((r) => r.group === g).map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.title}
                    <small> ・{r.status}</small>
                  </td>
                  <td><small>{r.priceText || "還沒填價格"}</small></td>
                  <td>
                    <span className="pc-amt">
                      $<input type="number" name={`amt_${r.id}`} min={0} max={100000} step={10} defaultValue={r.amount || ""} placeholder="0" aria-label={`${r.title} 朋友介紹每位折抵`} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="ph-actions">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "儲存中…" : "儲存各課程折扣"}</button>
        {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.message}</span>}
      </div>
    </form>
  );
}

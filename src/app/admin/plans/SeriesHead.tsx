"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import Linkify from "@/components/Linkify";
import { RUN_STATUS_LABEL, type RunStatus } from "@/lib/eventTypes";
import type { PlanSeries } from "@/lib/plans";
import { createSeriesSignup, saveSeries, syncSeriesSlots } from "./seriesActions";

// 月份主題裡一個系列（積木故事屋／樂高動滋動）的上方：主題、說明、帶入活動報名（migration 0039）
export default function SeriesHead({
  planId, section, label, row, canEdit, isAdmin, dated,
}: {
  planId: string; section: string; label: string; row: PlanSeries | null; canEdit: boolean; isAdmin: boolean; dated: number;
}) {
  const [editing, setEditing] = useState(false);
  const [theme, setTheme] = useState(row?.theme ?? "");
  const [summary, setSummary] = useState(row?.summary ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const run = row?.run ?? null;

  const save = () => start(async () => {
    const r = await saveSeries({ planId, section, theme, summary });
    setMsg(r.ok ? null : { ok: false, text: r.message });
    if (r.ok) setEditing(false);
  });
  const act = (fn: () => Promise<{ ok: boolean; message: string }>) => start(async () => {
    const r = await fn();
    setMsg({ ok: r.ok, text: r.message });
  });

  return (
    <div className="pln-series">
      {editing ? (
        <div className="pln-item-edit">
          <label className="wide">{label}的主題
            <input value={theme} onChange={(e) => setTheme(e.target.value)} maxLength={80} placeholder="例：年貨採買出任務" autoFocus />
          </label>
          <label className="wide">主題說明（建立報名時會帶入報名頁的簡介）
            <textarea rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={3000} />
          </label>
          <div className="adm-btns wide">
            <button type="button" className="btn btn-sm primary" onClick={save} disabled={busy}>{busy ? "儲存中…" : "儲存"}</button>
            <button type="button" className="btn btn-sm" disabled={busy}
              onClick={() => { setEditing(false); setTheme(row?.theme ?? ""); setSummary(row?.summary ?? ""); setMsg(null); }}>取消</button>
          </div>
        </div>
      ) : (
        <div className="pln-series-theme">
          <p className={row?.theme ? "pln-theme" : "pln-theme none"}>
            {row?.theme ? <>主題：<strong>{row.theme}</strong></> : "主題還沒決定"}
            {canEdit && <button type="button" className="adm-link" onClick={() => { setTheme(row?.theme ?? ""); setSummary(row?.summary ?? ""); setMsg(null); setEditing(true); }}>{row?.theme ? "編輯主題" : "填寫主題"}</button>}
          </p>
          {row?.summary && <p className="pln-notes"><Linkify text={row.summary} /></p>}
        </div>
      )}

      <div className="pln-series-signup lsn-noprint">
        {run ? (
          <>
            <span>📝 活動報名：<Link href={`/admin/events/runs/${run.id}`}>{run.title || label}</Link>
              <span className={`pln-run-badge ${run.status}`}>{RUN_STATUS_LABEL[run.status as RunStatus] ?? run.status}</span></span>
            {isAdmin && (
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => act(() => syncSeriesSlots(planId, section))}>
                {busy ? "更新中…" : "🔄 更新場次"}
              </button>
            )}
          </>
        ) : isAdmin ? (
          <>
            <button type="button" className="btn btn-sm primary" disabled={busy || !row?.theme || !dated}
              onClick={() => act(() => createSeriesSignup(planId, section))}>
              {busy ? "建立中…" : "➕ 建立報名草稿"}
            </button>
            <small className="muted">
              {!row?.theme ? "先填好主題才能建立報名" : !dated ? "先排至少一場（要有日期）" : `會帶入 ${dated} 場，時間、地點、名額、價格沿用上個月`}
            </small>
          </>
        ) : (
          <small className="muted">主題和場次排好後，請管理員按「建立報名草稿」帶入活動報名。</small>
        )}
      </div>
      {msg && <p className={`notice ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</p>}
    </div>
  );
}

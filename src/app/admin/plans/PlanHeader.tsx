"use client";

import { useRouter } from "next/navigation";
import ConfirmButton from "@/app/admin/ConfirmButton";
import { useState, useTransition } from "react";
import { PLAN_STATUS, monthRange, planOwners, type Plan } from "@/lib/plans";
import TeacherPicks from "./TeacherPicks";
import { deletePlan, setPlanStatus, updatePlan } from "./actions";

type T = { id: string; name: string; nickname: string | null };

// 規劃頁上方：狀態切換、編輯主題與日期、刪除（管理員）
export default function PlanHeader({ plan, canEdit, isAdmin, teachers }: { plan: Plan; canEdit: boolean; isAdmin: boolean; teachers: T[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({
    title: plan.title, theme: plan.theme ?? "", start: plan.start_date ?? "", end: plan.end_date ?? "", summary: plan.summary ?? "",
  });
  const [owners, setOwners] = useState<string[]>(planOwners(plan));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  return (
    <div className="pln-head-tools lsn-noprint">
      <div className="pln-status" role="group" aria-label="狀態">
        {PLAN_STATUS.map((s) => (
          <button key={s.value} type="button" disabled={!canEdit || busy}
            className={`pln-status-btn ${s.value}${plan.status === s.value ? " on" : ""}`}
            onClick={() => start(async () => { const r = await setPlanStatus(plan.id, s.value); setMsg(r.ok ? null : r.message); })}>
            {s.label}
          </button>
        ))}
      </div>
      {canEdit && !editing && <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>{plan.kind === "month" ? "編輯名稱與月份" : "編輯名稱、主題與日期"}</button>}
      {isAdmin && (
        <ConfirmButton label="刪除規劃" disabled={busy}
          message={`確定刪除「${plan.title}」？規劃內容、留言、待辦都會一起刪除，無法復原。`}
          onConfirm={() => start(async () => { const r = await deletePlan(plan.id); if (r.ok) router.push("/admin/plans"); else setMsg(r.message); })} />
      )}
      {editing && (
        <div className="adm-panel pln-info-edit">
          <div className="adm-grid">
            {/* 月份主題的主題在下方「積木故事屋」「樂高動滋動」各自填（0039） */}
            {plan.kind !== "month" && <div className="field adm-wide"><label htmlFor="p-theme">主題 <small>討論完後填寫</small></label>
              <input id="p-theme" value={f.theme} onChange={set("theme")} maxLength={80} placeholder="例：恐龍探險隊" /></div>}
            <div className="field"><label htmlFor="p-title">名稱</label><input id="p-title" value={f.title} onChange={set("title")} maxLength={80} /></div>
            {plan.kind === "month" ? (
              <div className="field"><label htmlFor="p-month">月份</label>
                <input id="p-month" type="month" value={f.start.slice(0, 7)}
                  onChange={(e) => { const r = monthRange(e.target.value); if (r) setF((x) => ({ ...x, start: r.start, end: r.end })); }} />
              </div>
            ) : (
              <>
                <div className="field"><label htmlFor="p-start">開始日期</label><input id="p-start" type="date" value={f.start} onChange={set("start")} /></div>
                <div className="field"><label htmlFor="p-end">結束日期</label><input id="p-end" type="date" value={f.end} onChange={set("end")} /></div>
              </>
            )}
            <div className="field adm-wide"><span className="ev-field-label">負責老師 <small>可以複選，每位都能修改這份規劃</small></span>
              <TeacherPicks teachers={teachers} value={owners} onChange={setOwners} />
            </div>
            <div className="field adm-wide"><label htmlFor="p-sum">主題說明、目標</label><textarea id="p-sum" rows={3} value={f.summary} onChange={set("summary")} maxLength={3000} /></div>
          </div>
          <div className="adm-btns">
            <button type="button" className="btn btn-sm primary" disabled={busy}
              onClick={() => start(async () => { const r = await updatePlan({ id: plan.id, ...f, ownerIds: owners }); setMsg(r.ok ? null : r.message); if (r.ok) setEditing(false); })}>
              {busy ? "儲存中…" : "儲存"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setEditing(false)} disabled={busy}>取消</button>
          </div>
        </div>
      )}
      {msg && <p className="notice err" role="status">{msg}</p>}
    </div>
  );
}

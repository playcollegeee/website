"use client";

import { useMemo, useState, useTransition } from "react";
import { gradeLabel } from "@/lib/eventTypes";
import { parseImport } from "@/lib/learningImport";
import { importRecords, type HiResult, type PreviewRow } from "../historyActions";

const COL_LABEL: Record<string, string> = { date: "日期", child: "孩子姓名", phone: "電話", title: "課程", category: "系列", grade: "年級", parent: "家長" };

export default function ImportForm() {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("");
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [msg, setMsg] = useState<HiResult | null>(null);
  const [busy, start] = useTransition();
  const parsed = useMemo(() => parseImport(text, { title, date, category }), [text, title, date, category]);
  const reset = () => { setPreview(null); setMsg(null); };
  const okCount = preview?.filter((r) => r.status === "ok").length ?? 0;

  return (
    <>
      <div className="adm-panel ev-form">
        <div className="adm-grid">
          <label>這批的課程名稱（每列都一樣時填）<input value={title} maxLength={80} onChange={(e) => { setTitle(e.target.value); reset(); }} placeholder="例：萬聖節積木派對" /></label>
          <label>上課日期（每列都一樣時填）<input type="date" value={date} onChange={(e) => { setDate(e.target.value); reset(); }} /></label>
          <label>系列（選填）<input value={category} maxLength={40} onChange={(e) => { setCategory(e.target.value); reset(); }} placeholder="例：樂高" /></label>
        </div>
        <label className="lh-paste">
          貼上表格
          <textarea value={text} rows={8} onChange={(e) => { setText(e.target.value); reset(); }} placeholder={"時間戳記\t孩子姓名\t家長電話\t年級\n2025/10/31 下午 2:10:00\t王小明\t0912345678\t小三"} />
        </label>
        {parsed.rows.length > 0 && (
          <p className="hint">
            認到的欄位：{Object.entries(parsed.columns).map(([k, v]) => `${COL_LABEL[k]}＝「${v}」`).join("、") || "沒有"}；共 {parsed.rows.length} 位孩子。
            {parsed.rows.length > 500 && " 一次最多 500 筆，請分批。"}
          </p>
        )}
        <button
          type="button"
          className="btn btn-sm primary"
          disabled={busy || parsed.rows.length === 0 || parsed.rows.length > 500}
          onClick={() => start(async () => { const r = await importRecords(parsed.rows, false); setMsg(r); setPreview(r.rows ?? null); })}
        >
          {busy && !preview ? "處理中…" : "先預覽"}
        </button>
        {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.message}</span>}
      </div>

      {preview && (
        <div className="adm-panel">
          <h2>預覽 <small>可匯入 {okCount} 筆</small></h2>
          <div className="adm-scroll">
            <table className="adm-table lh-import">
              <thead><tr><th>行</th><th>日期</th><th>孩子</th><th>電話</th><th>課程</th><th>名單</th><th>結果</th></tr></thead>
              <tbody>
                {preview.map((r, i) => (
                  <tr key={i} className={r.status === "ok" ? undefined : "lh-skip"}>
                    <td>{r.line}</td>
                    <td>{r.date.replace(/-/g, "/")}</td>
                    <td>{r.child}{r.grade !== null && <div className="hint">{gradeLabel(r.grade)}</div>}</td>
                    <td>{r.phone}</td>
                    <td>{r.title}{r.category && <div className="hint">{r.category}</div>}</td>
                    <td>{r.status === "error" ? "" : r.family === "existing" ? (r.person === "existing" ? "已在名單" : `新孩子（${r.familyName}）`) : "新家庭"}</td>
                    <td>{r.status === "ok" ? "✓ 會匯入" : <span className="lh-err">{r.problem}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="btn btn-sm primary"
            disabled={busy || okCount === 0}
            onClick={() => start(async () => { const r = await importRecords(parsed.rows, true); setMsg(r); if (r.ok) { setPreview(null); setText(""); } else if (r.rows) setPreview(r.rows); })}
          >
            {busy ? "匯入中…" : `確定匯入 ${okCount} 筆`}
          </button>
        </div>
      )}
    </>
  );
}

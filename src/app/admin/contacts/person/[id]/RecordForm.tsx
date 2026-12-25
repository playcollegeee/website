"use client";

import { useRef, useState, useTransition } from "react";
import { addRecord, type HiResult } from "../../historyActions";

// 學習歷程頁：補登一筆以前上過的課
export default function RecordForm({ personId, categories }: { personId: string; categories: string[] }) {
  const [msg, setMsg] = useState<HiResult | null>(null);
  const [busy, start] = useTransition();
  const ref = useRef<HTMLFormElement>(null);
  const opts = [...new Set([...categories, "樂高", "3D 列印", "美學", "冬令營", "夏令營"])];
  return (
    <form
      ref={ref}
      className="adm-panel ev-form"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await addRecord(fd);
          setMsg(r);
          if (r.ok) ref.current?.reset();
        });
      }}
    >
      <h2>補登一筆</h2>
      <input type="hidden" name="person_id" value={personId} />
      <div className="adm-grid">
        <label>上課日期（多天的課填第一天）<input type="date" name="taken_on" required /></label>
        <label>課程名稱<input name="title" maxLength={80} required placeholder="例：萬聖節積木派對" /></label>
        <label>
          系列（選填）
          <input name="category" maxLength={40} list="lh-cats" />
          <datalist id="lh-cats">{opts.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label>堂數（選填）<input type="number" name="lessons" min={1} max={200} inputMode="numeric" /></label>
        <label className="adm-wide">備註（選填）<input name="note" maxLength={300} placeholder="例：作品是自動門機關" /></label>
      </div>
      <button type="submit" className="btn btn-sm primary" disabled={busy}>{busy ? "處理中…" : "補登"}</button>
      {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.message}</span>}
    </form>
  );
}

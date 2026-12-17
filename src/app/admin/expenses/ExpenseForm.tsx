"use client";

import { useState, useTransition } from "react";
import { shrinkImage } from "@/lib/imageShrink";
import { RECEIPT_MAX_BYTES, type ExpenseCategory, type ExpenseClaim } from "@/lib/expenses";
import type { ExpenseResult } from "./actions";

const todayTw = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);

// 老師：新增或修改一筆報帳。手機拍收據後先在瀏覽器縮小（長邊 2000px）再上傳
export default function ExpenseForm({
  value, categories, save, receiptUrl,
}: {
  value?: ExpenseClaim;
  categories: ExpenseCategory[];
  save: (fd: FormData) => Promise<ExpenseResult>;
  receiptUrl?: string | null;
}) {
  const v = value;
  const [msg, setMsg] = useState<ExpenseResult | null>(null);
  const [busy, start] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileErr, setFileErr] = useState("");
  const [working, setWorking] = useState(false);

  async function pick(f: File | undefined) {
    setFileErr("");
    setFile(null);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    if (!f) return;
    if (f.type === "application/pdf") {
      if (f.size > RECEIPT_MAX_BYTES) return setFileErr("PDF 太大（上限 4 MB），請改用截圖");
      setFile(f);
      return;
    }
    setWorking(true);
    try {
      const { blob } = await shrinkImage(f, 2000, 0.85);
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      const out = new File([blob], `${(f.name || "收據").replace(/\.[^.]+$/, "")}.${ext}`, { type: blob.type });
      setFile(out);
      setPreview(URL.createObjectURL(out));
    } catch (e) {
      setFileErr(e instanceof Error ? e.message : "照片處理失敗，請換一張試試");
    } finally {
      setWorking(false);
    }
  }

  // 下拉選單：啟用中的分類＋這筆原本的分類（就算之後停用了也要看得到）
  const opts = categories.filter((c) => c.active || c.id === v?.category_id);

  return (
    <form
      className="ev-form exp-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        fd.delete("receipt_pick");
        if (file) fd.set("receipt", file);
        start(async () => {
          const r = await save(fd);
          setMsg(r);
          if (r.ok && !v) {
            form.reset();
            void pick(undefined);
          }
        });
      }}
    >
      {v && <input type="hidden" name="id" value={v.id} />}
      {v?.status === "returned" && v.review_note && (
        <p className="exp-returned" role="note">退回原因：{v.review_note}</p>
      )}

      <div className="exp-receipt">
        <label className="exp-drop">
          <span>{v ? "換一張收據（不換就不用選）" : "收據照片或 PDF *"}</span>
          <input
            type="file"
            name="receipt_pick"
            accept="image/*,application/pdf"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <small className="hint">手機可以直接拍照；發票、收據要拍清楚金額、日期、店家與統編</small>
        </label>
        {working && <p className="hint" role="status">照片處理中…</p>}
        {fileErr && <p className="ph-msg err" role="alert">{fileErr}</p>}
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="收據預覽" className="exp-thumb" />
        ) : file ? (
          <p className="hint">📕 {file.name}</p>
        ) : v && receiptUrl ? (
          <a href={receiptUrl} target="_blank" rel="noreferrer" className="hint">目前的收據：{v.receipt_name ?? "打開"}</a>
        ) : null}
      </div>

      <div className="pc-grid">
        <label>
          消費日期 *
          <input type="date" name="spent_on" required defaultValue={v?.spent_on ?? todayTw()} max={todayTw()} />
        </label>
        <label>
          金額（元）*
          <input name="amount" required inputMode="numeric" pattern="[0-9,]*" defaultValue={v?.amount ?? ""} placeholder="例：1280" />
        </label>
        <label>
          店家 *
          <input name="vendor" required maxLength={80} defaultValue={v?.vendor ?? ""} placeholder="例：誠品、蝦皮、五金行" />
        </label>
        <label>
          分類
          <select name="category_id" defaultValue={v?.category_id ?? ""}>
            <option value="">（請選擇）</option>
            {opts.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        用途 *
        <input name="purpose" required maxLength={300} defaultValue={v?.purpose ?? ""} placeholder="例：玩樂班 LEGO 齒輪補充零件、冬令營第 1 梯光劍材料" />
      </label>
      <details className="pc-adv" open={!!(v?.invoice_no || v?.buyer_tax_id || v?.note)}>
        <summary>發票號碼、統編、備註（有就填，沒有可以不填）</summary>
        <div className="pc-grid">
          <label>
            發票號碼
            <input name="invoice_no" maxLength={20} defaultValue={v?.invoice_no ?? ""} placeholder="例：AB12345678" autoCapitalize="characters" />
            <small className="hint">填了可以幫忙檢查有沒有重複報帳</small>
          </label>
          <label>
            發票上的統編
            <input name="buyer_tax_id" maxLength={10} inputMode="numeric" defaultValue={v?.buyer_tax_id ?? ""} placeholder="8 碼數字" />
          </label>
          <label>
            備註
            <input name="note" maxLength={500} defaultValue={v?.note ?? ""} />
          </label>
        </div>
      </details>
      <label className="check">
        <input type="checkbox" name="has_paper" defaultChecked={v?.has_paper ?? true} />
        <span>有紙本收據（送出後請把正本交給管理員或行政；電子發票沒有紙本就取消勾選）</span>
      </label>
      <div className="ph-actions">
        <button type="submit" className="btn primary" disabled={busy || working}>
          {busy ? "送出中…" : !v ? "送出報帳" : v.status === "returned" ? "補件後重新送出" : "儲存修改"}
        </button>
        {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.message}</span>}
      </div>
      {msg?.warn && <p className="adm-warn" role="alert">⚠ {msg.warn}</p>}
    </form>
  );
}

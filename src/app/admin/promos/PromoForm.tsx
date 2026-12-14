"use client";

import { useState, useTransition } from "react";
import type { PromoCode } from "@/lib/promo";
import type { PromoResult } from "./actions";

// 自動產生優惠碼：6 碼大寫英數，去掉容易看錯的 0 O 1 I L（2026-12-14 使用者要求一鍵產生）
const CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function randomCode(len = 6) {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => CHARS[n % CHARS.length]).join("");
}

// 後台：新增／修改一組朋友介紹優惠碼
export default function PromoForm({ value, save }: { value?: PromoCode; save: (fd: FormData) => Promise<PromoResult> }) {
  const [msg, setMsg] = useState<PromoResult | null>(null);
  const [busy, start] = useTransition();
  const v = value;
  const [code, setCode] = useState(v?.code ?? "");
  return (
    <form
      className="ev-form pc-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const r = await save(fd);
          setMsg(r);
          if (r.ok && !v) {
            form.reset();
            setCode("");
          }
        });
      }}
    >
      {v && <input type="hidden" name="id" value={v.id} />}
      <div className="pc-grid">
        <label>
          優惠碼 *
          <span className="pc-code-row">
            <input name="code" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={20} placeholder="例：AMING" autoCapitalize="characters" className="pc-code" />
            {!v && (
              <button type="button" className="btn btn-sm" onClick={() => setCode(randomCode())}>🎲 自動產生</button>
            )}
          </span>
          <small className="hint">{v ? "3～20 個英文或數字，家長輸入不分大小寫" : "可以自己取（例：朋友名字），或按「自動產生」"}</small>
        </label>
        <label>
          介紹人 *
          <input name="referrer" defaultValue={v?.referrer ?? ""} required maxLength={60} placeholder="例：阿明（大學同學）" />
          <small className="hint">只有後台看得到</small>
        </label>
      </div>
      {/* 期間、使用上限、備註不常用，收進進階設定（2026-12-14 使用者要求）；有填值時預設展開 */}
      <details className="pc-adv" open={!!(v?.starts_on || v?.ends_on || v?.max_uses || v?.note)}>
        <summary>進階設定（有效期間、使用上限、備註，都可以不填）</summary>
        <div className="pc-grid">
          <label>
            開始日
            <input type="date" name="starts_on" defaultValue={v?.starts_on ?? ""} />
          </label>
          <label>
            結束日（含當天）
            <input type="date" name="ends_on" defaultValue={v?.ends_on ?? ""} />
            <small className="hint">留白＝一直有效</small>
          </label>
          <label>
            使用上限（次）
            <input type="number" name="max_uses" min={1} step={1} defaultValue={v?.max_uses ?? ""} placeholder="不限" />
            <small className="hint">一次報名多個梯次算 1 次</small>
          </label>
          <label>
            備註
            <input name="note" defaultValue={v?.note ?? ""} maxLength={300} />
          </label>
        </div>
      </details>
      <label className="check">
        <input type="checkbox" name="stackable" defaultChecked={v?.stackable ?? false} />
        <span>可以和早鳥價、多梯優惠一起用（不勾：遇到早鳥價或多梯優惠就不再折，只記介紹人）</span>
      </label>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={v?.active ?? true} />
        <span>啟用（取消勾選＝停用，家長輸入會顯示找不到）</span>
      </label>
      <div className="ph-actions">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "儲存中…" : v ? "儲存" : "建立優惠碼"}</button>
        {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.message}</span>}
      </div>
    </form>
  );
}

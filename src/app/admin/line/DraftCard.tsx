"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import ConfirmButton from "../ConfirmButton";
import { markCopied, redraft, sendNow, type LineResult } from "./actions";

// 一位家長的待處理草稿：老師改好後「複製」到 LINE App 貼上（預設），或「直接送出」（用 1 則）
export default function DraftCard({
  id, name, draft, canPush, remaining,
}: {
  id: string;
  name: string;
  draft: string;
  canPush: boolean;
  remaining: number | null; // 本月剩餘則數；null＝不知道
}) {
  const [text, setText] = useState(draft);
  const [result, setResult] = useState<LineResult | null>(null);
  const [done, setDone] = useState(false); // 已複製或已送出
  const [busy, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const run = (fn: () => Promise<LineResult>) =>
    start(async () => {
      const r = await fn();
      setResult(r);
      if (r.ok) setDone(true);
    });
  // 重新擬稿：成功就重新整理頁面（頁面用草稿更新時間當 key，卡片會換成新草稿）
  const again = () =>
    start(async () => {
      const r = await redraft(id);
      if (r.ok) router.refresh();
      else setResult(r);
    });

  async function copy() {
    let copied = false;
    try {
      await navigator.clipboard.writeText(text.trim());
      copied = true;
    } catch {
      // 不能用剪貼簿（部分瀏覽器）：選取文字，讓老師自己長按複製
      box.current?.select();
    }
    if (!copied) {
      setResult({ ok: false, message: "瀏覽器不讓自動複製：文字已選取，請長按（或 Ctrl＋C）複製後，再按一次這個按鈕。" });
      return;
    }
    run(() => markCopied(id, text));
  }

  return (
    <div className="line-draft">
      <label className="line-draft-label" htmlFor={`d-${id}`}>回覆草稿（可以直接修改）</label>
      <textarea
        id={`d-${id}`}
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.min(14, Math.max(6, Math.ceil(text.length / 28) + 1))}
        maxLength={2000}
        disabled={busy || done}
      />
      {!done && (
        <div className="line-draft-actions">
          <button type="button" className="btn btn-sm line" disabled={busy || !text.trim()} onClick={copy}>
            {busy ? "處理中…" : "📋 複製，到 LINE 貼上"}
          </button>
          {canPush && (
            <ConfirmButton
              className="btn btn-sm"
              label="直接送出"
              disabled={busy || !text.trim() || remaining === 0}
              message={`直接傳給「${name}」？會用掉 1 則免費額度${remaining !== null ? `（本月還剩 ${remaining} 則）` : ""}`}
              confirmLabel="送出"
              onConfirm={() => run(() => sendNow(id, text))}
            />
          )}
          <button type="button" className="adm-link" disabled={busy} onClick={again}>🔄 重新擬稿</button>
        </div>
      )}
      {result && (
        <p className={`notice ${result.ok ? "ok" : "err"}`} role="status">{result.message}</p>
      )}
    </div>
  );
}

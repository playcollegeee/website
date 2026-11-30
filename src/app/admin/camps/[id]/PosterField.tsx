"use client";

import { useState, useTransition } from "react";
import { shrinkImage } from "@/lib/imageShrink";
import type { CampPhoto } from "@/lib/campTypes";
import ConfirmButton from "../../ConfirmButton";
import { clearCampPoster, setCampPoster } from "../actions";

// 後台：上傳海報（總海報／梯次海報）。選了檔案就直接上傳，不用另外按儲存。
// 原檔 2160×2700 在瀏覽器先縮成長邊 2000px（1600×2000），官網再等比例縮小顯示
export default function PosterField({ kind, id, poster, label }: { kind: "season" | "program"; id: string; poster: CampPhoto | null; label: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const out = await shrinkImage(f, 2000, 0.9);
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("id", id);
      fd.set("file", out.blob, `poster.${out.blob.type === "image/webp" ? "webp" : "jpg"}`);
      fd.set("width", String(out.width));
      fd.set("height", String(out.height));
      start(async () => {
        const r = await setCampPoster(fd);
        setMsg({ ok: r.ok, text: r.message });
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "圖片處理失敗" });
    }
  }

  return (
    <div className="cmp-poster" aria-busy={busy}>
      <label className="cmp-poster-img">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster.url} alt={`${label}預覽`} width={poster.width} height={poster.height} />
        ) : (
          <span className="ph-empty">＋ {label}<small>直式 2160×2700（4:5）</small></span>
        )}
        <span className="ph-img-btn">{busy ? "上傳中…" : poster ? "換一張" : "選擇海報"}</span>
        <input type="file" accept="image/*" onChange={pick} disabled={busy} className="sr-only" />
      </label>
      <div className="cmp-poster-side">
        <strong>{label}</strong>
        <p className="hint">
          {kind === "season"
            ? "放在官網「選一個營隊」上方，會等比例縮小；家長點一下可以看大圖。"
            : "家長打開營隊詳情就看得到，報名頁左邊也會放這張。"}
          選好圖片就會直接上傳。
        </p>
        {poster && (
          <p className="ph-actions">
            <a href={poster.url} target="_blank" rel="noopener noreferrer" className="adm-inline">看大圖</a>
            <ConfirmButton label="拿掉海報" message="確定拿掉這張海報嗎？" confirmLabel="確定拿掉" onConfirm={() => start(async () => {
              const r = await clearCampPoster(kind, id);
              setMsg({ ok: r.ok, text: r.message });
            })} />
          </p>
        )}
        {msg && <span className={`ph-msg ${msg.ok ? "ok" : "err"}`} role="status">{msg.text}</span>}
      </div>
    </div>
  );
}

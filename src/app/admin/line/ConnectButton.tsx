"use client";

import { useState, useTransition } from "react";
import { connectWebhook, type LineResult } from "./actions";

// 管理員：一鍵把 Webhook 網址設到 LINE，並請 LINE 測試連線
export default function ConnectButton({ label }: { label: string }) {
  const [busy, start] = useTransition();
  const [r, setR] = useState<LineResult | null>(null);
  return (
    <span className="line-connect">
      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => start(async () => setR(await connectWebhook()))}>
        {busy ? "設定中…" : label}
      </button>
      {r && <span className={`notice ${r.ok ? "ok" : "err"}`} role="status">{r.message}</span>}
    </span>
  );
}

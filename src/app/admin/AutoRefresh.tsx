"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 2500; // 開著頁面時每 2.5 秒檢查一次
const HIDDEN_MS = 15000; // 切到別的分頁時放慢

// 後台頁面自動更新（會議室白板以外、課程規劃頁）：定期問伺服器資料有沒有變，變了才重新整理。
// src 是回傳 { stamp } 的網址（資料指紋）。
// router.refresh() 只更新伺服器的資料，老師正在打的字、展開的區塊都會保留。
// every：開著時幾毫秒問一次；pauseHidden：切走就完全不問（切回來馬上問一次）；
// holdWhileTyping：游標在輸入框裡時先不重新整理，等離開輸入框的下一輪再更新（LINE 訊息頁用）。
export default function AutoRefresh({
  src, every = EVERY_MS, pauseHidden = false, holdWhileTyping = false,
}: {
  src: string;
  every?: number;
  pauseHidden?: boolean;
  holdWhileTyping?: boolean;
}) {
  const router = useRouter();
  const last = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      try {
        const res = await fetch(src, { cache: "no-store" });
        if (res.ok) {
          const { stamp } = (await res.json()) as { stamp?: string };
          const typing = holdWhileTyping && document.activeElement instanceof HTMLTextAreaElement;
          if (stamp && !(typing && last.current && last.current !== stamp)) {
            if (last.current && last.current !== stamp) router.refresh();
            last.current = stamp;
          }
        }
      } catch {
        // 網路斷了就下一輪再試
      }
      if (stopped) return;
      const hidden = document.visibilityState === "hidden";
      if (hidden && pauseHidden) { timer = null; return; }
      timer = setTimeout(tick, hidden ? Math.max(HIDDEN_MS, every) : every);
    };

    const onVis = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(tick, 50);
    };

    void tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [src, router, every, pauseHidden, holdWhileTyping]);

  return null;
}

"use client";

import { useEffect, useRef, useState } from "react";

// 活動系列：左右滑動瀏覽（2026-12-03 使用者要求，原本往下排越來越長）
// 手機用手指滑；電腦旁邊有 ‹ › 按鈕。動畫尊重 prefers-reduced-motion
export default function SeriesStrip({ children, label }: { children: React.ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const go = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <div className="ser-strip-wrap">
      <div ref={ref} className="ser-strip" role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
      <div className="ser-strip-nav">
        <button type="button" className="ser-strip-btn" onClick={() => go(-1)} disabled={edge.start} aria-label="上一個">‹</button>
        <button type="button" className="ser-strip-btn" onClick={() => go(1)} disabled={edge.end} aria-label="下一個">›</button>
      </div>
    </div>
  );
}

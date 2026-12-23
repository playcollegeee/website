"use client";

// 數字跳動（2026-12-23）：首頁數據帶的數字捲進畫面時，從 0 跳到實際數字
// - 互動參考 React Bits「Count Up」（https://reactbits.dev，MIT + Commons Clause），程式自行改寫，只用已安裝的 framer-motion
// - 伺服器先輸出完整數字（搜尋引擎、沒開 JavaScript 的人都看得到正確數字），讀屏軟體也只讀完整數字
// - 一開始就在畫面上的數字不跳，直接顯示；只播一次
// - 尊重 prefers-reduced-motion：關閉動態效果時直接顯示完整數字
// - 數字格式：「1500+」「5」「3」這類「前綴＋數字＋後綴」，原本有千分位逗號就保留逗號
import { animate, useInView } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function CountUp({ value, className }: { value: string; className?: string }) {
  const m = value.match(/^(\D*)([\d,]+)(.*)$/);
  const prefix = m?.[1] ?? "";
  const target = m ? Number(m[2].replace(/,/g, "")) : NaN;
  const comma = m?.[2].includes(",") ?? false;
  const suffix = m?.[3] ?? "";

  const ref = useRef<HTMLSpanElement>(null);
  const [armed, setArmed] = useState(false);
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });

  const fmt = (n: number) => prefix + (comma ? Math.round(n).toLocaleString("en-US") : String(Math.round(n))) + suffix;

  // 還在畫面下方的數字，畫面顯示前先歸零，等捲到再跳
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el || !Number.isFinite(target) || target <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.textContent = fmt(0);
    setArmed(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!armed || !inView || !ref.current) return;
    const el = ref.current;
    const controls = animate(0, target, {
      duration: target >= 100 ? 1.6 : 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = fmt(v);
      },
      onComplete: () => {
        el.textContent = value;
      },
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, inView]);

  return (
    <span className={className}>
      <span ref={ref} aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </span>
  );
}

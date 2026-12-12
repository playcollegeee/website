"use client";

// 全站內容進場動畫（framer-motion，2026-12-12）：區塊捲進畫面時，由下往上淡入
// - 放在 (site)/layout.tsx，每次換頁重新掃描，各頁不用個別改程式
// - 只處理「一開始在畫面下方」的區塊；首屏內容直接顯示，不會閃一下
// - 同一組卡片（同一個父元素）依序進場，間隔 0.08 秒
// - 播完就清掉行內樣式，不影響卡片原本的滑鼠效果；只播一次
// - 尊重 prefers-reduced-motion：關閉動態效果時完全不處理
// - 不想要進場效果的區塊加 data-no-reveal
import { animate, inView } from "framer-motion/dom";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

// 要進場的元素：區塊標題、卡片格子的每一格、主打課程左右兩欄、數據帶每一格、工作坊卡片，
// 以及活動與工作坊頁的主打入門大卡、活動系列滑動列、工作坊照片，和沒有 section-head 的小區塊（h2＋說明＋按鈕）
const TARGETS = [
  "main section .section-head",
  "main section .grid > *",
  "main section .featured > *",
  "main .stats > *",
  "main .wk-card",
  "main .ser-feat-sec .container > *",
  "main .ser-strip-wrap",
  "main .wk-photos-sec .container > *",
  "main section > .container > h2",
  "main section > .container > h2 + .lead",
  "main section > .container > h2 ~ .btn-row",
].join(", ");
// 這些區域有自己的動畫或是表單，不碰
const SKIP = ".marquee, .hero2, .page-top, form, [data-no-reveal]";

export default function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const all = Array.from(document.querySelectorAll<HTMLElement>(TARGETS));
    const set = new Set(all);
    const els = all.filter((el) => {
      if (el.closest(SKIP)) return false;
      // 外層已經會進場的，裡面就不再重複
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      // 首屏看得到的直接顯示
      return el.getBoundingClientRect().top > window.innerHeight;
    });

    const stops: (() => void)[] = [];
    const order = new Map<Element, number>();
    for (const el of els) {
      const parent = el.parentElement;
      const i = parent ? order.get(parent) ?? 0 : 0;
      if (parent) order.set(parent, i + 1);
      el.style.opacity = "0";
      el.style.transform = "translateY(28px)";
      stops.push(
        inView(
          el,
          () => {
            animate(
              el,
              { opacity: [0, 1], transform: ["translateY(28px)", "translateY(0px)"] },
              { duration: 0.6, delay: Math.min(i, 5) * 0.08, ease: [0.22, 1, 0.36, 1] },
            ).then(() =>
              // framer-motion 播完會把最後的值寫回行內樣式，等下一格畫面再清掉
              requestAnimationFrame(() => {
                el.style.opacity = "";
                el.style.transform = "";
              }),
            );
          },
          { amount: 0.15 },
        ),
      );
    }
    return () => {
      stops.forEach((s) => s());
      // 換頁時還沒播的元素恢復原狀，避免留在隱藏狀態
      els.forEach((el) => {
        el.style.opacity = "";
        el.style.transform = "";
      });
    };
  }, [pathname]);

  return null;
}

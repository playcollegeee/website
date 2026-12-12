"use client";

// 捲動進場動畫（framer-motion）：區塊捲進畫面時，子項目依序由下往上淡入
// - 只載入 domAnimation 功能包（LazyMotion＋m），比完整 motion 元件小很多
// - 尊重 prefers-reduced-motion：globals.css 的 .reveal-item 規則會直接顯示卡片，不做位移與淡入
//   （伺服器先輸出的隱藏樣式要靠 CSS 蓋掉，只在瀏覽器判斷會來不及）
// - 只播一次（once），捲回去不會重播
import { LazyMotion, MotionConfig, domAnimation, m, type Variants } from "framer-motion";
import type { ReactNode } from "react";

const group: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.12 } },
};

const item: Variants = {
  hidden: { opacity: 0, y: 32 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } },
};

/** 外層：包住一組卡片，捲進畫面約兩成時開始播放 */
export function RevealGroup({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <m.div className={className} variants={group} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
          {children}
        </m.div>
      </MotionConfig>
    </LazyMotion>
  );
}

/** 內層：每張卡片，跟著外層的節奏依序進場 */
export function RevealItem({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <m.div className={`reveal-item${className ? ` ${className}` : ""}`} variants={item}>
      {children}
    </m.div>
  );
}

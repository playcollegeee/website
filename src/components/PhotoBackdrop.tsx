"use client";

/**
 * 區塊背景照片輪播（2026-11-29，首頁「快速找課程」）
 * - 照片疊在一起，每 6 秒淡入下一張，同時慢慢放大一點點
 * - 上面蓋一層半透明底色把照片刷淡，前面的文字與按鈕才看得清楚
 * - 只有一張照片時就是一張刷淡的背景；開了「減少動態效果」只顯示第一張、不輪播
 * - 區塊離開畫面或分頁在背景時暫停
 */
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export type BackdropPhoto = { src: string; alt: string };

const STEP_MS = 6000;

export default function PhotoBackdrop({ photos }: { photos: BackdropPhoto[] }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (photos.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    if (ref.current) io.observe(ref.current);
    const t = window.setInterval(() => {
      if (visible && !document.hidden) setI((x) => (x + 1) % photos.length);
    }, STEP_MS);
    return () => {
      window.clearInterval(t);
      io.disconnect();
    };
  }, [photos.length]);

  if (photos.length === 0) return null;
  return (
    <div className="pbd" ref={ref} aria-hidden="true">
      {photos.map((p, k) => (
        <Image
          key={p.src}
          src={p.src}
          alt=""
          fill
          sizes="100vw"
          className={k === i ? "on" : undefined}
          // 第一張先載，其他的等需要時再載
          loading={k === 0 ? "eager" : "lazy"}
        />
      ))}
      <span className="pbd-wash" />
    </div>
  );
}

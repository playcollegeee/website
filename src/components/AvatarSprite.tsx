"use client";

import { useEffect, useMemo, useRef } from "react";
import { compose, type Atlas, type Recipe } from "@/lib/avatar";

export type Box = { x: number; y: number; w: number; h: number };
/** 角色在 128×128 原生格裡實際用到的範圍（含武器與符號） */
export const VIEW: Box = { x: 22, y: 10, w: 90, h: 108 };
/** 腳底中心在 VIEW 裡的位置（比例），用來對準地面 */
export const FOOT = { x: 42 / 90, y: 105 / 108 };
const HIP = 86; // 呼吸時這一列以上往下 1 格

/** 把來源畫布的一塊畫到固定大小的小畫布（像素不平滑） */
export function Pixel({ src, box, className, label }: { src: CanvasImageSource | null; box: Box; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { x, y, w, h } = box;
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (src) ctx.drawImage(src, x, y, w, h, 0, 0, w, h);
  }, [src, x, y, w, h]);
  return <canvas ref={ref} width={w} height={h} className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}

/** 圖集裡的單一部件（裝備圖示、轉職剪影） */
export function Part({ atlas, name, className, label }: { atlas: Atlas | null; name: string; className?: string; label?: string }) {
  const r = atlas?.map[name];
  return <Pixel src={r && atlas ? atlas.img : null} box={{ x: r?.[0] ?? 0, y: r?.[1] ?? 0, w: r?.[2] ?? 32, h: r?.[3] ?? 32 }} className={className} label={label} />;
}

/** 選項小圖：用同一套合成畫出「換成這個選項」的樣子 */
export function Look({ atlas, recipe, box }: { atlas: Atlas | null; recipe: Recipe; box: Box }) {
  const key = JSON.stringify(recipe);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const src = useMemo(() => (atlas ? compose(atlas, recipe) : null), [atlas, key]);
  return <Pixel src={src} box={box} />;
}

/** 站在場景裡的角色：待機呼吸（上半身上下 1 格）＋眨眼 */
export function Hero({ atlas, recipe, label, phase = 0 }: { atlas: Atlas | null; recipe: Recipe; label?: string; phase?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(recipe);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const frames = useMemo(() => (atlas ? [compose(atlas, recipe), compose(atlas, recipe, true)] : null), [atlas, key]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !frames) return;
    const draw = (src: HTMLCanvasElement, down: boolean) => {
      const { x, y, w, h } = VIEW;
      const top = HIP - y;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(src, x, HIP, w, h - top, 0, top, w, h - top);
      if (down) {
        ctx.clearRect(0, top, w, 1);
        ctx.drawImage(src, x, y, w, top, 0, 1, w, top);
      } else ctx.drawImage(src, x, y, w, top, 0, 0, w, top);
    };
    draw(frames[0], false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let n = phase;
    let t: ReturnType<typeof setTimeout>;
    // 每格 160 毫秒：4 格一次呼吸，約 4 秒眨一次眼
    const tick = () => {
      n++;
      draw(frames[n % 26 === 0 ? 1 : 0], n % 8 >= 4);
      t = setTimeout(tick, 160);
    };
    t = setTimeout(tick, 160);
    return () => clearTimeout(t);
  }, [frames, phase]);
  return <canvas ref={ref} width={VIEW.w} height={VIEW.h} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}

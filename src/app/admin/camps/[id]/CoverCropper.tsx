"use client";

import { useRef, useState } from "react";
import { COVER_ZOOM_MAX, cropStyle, type CoverCrop } from "@/lib/campTypes";

// 後台：營隊封面的位置調整（2026-11-30 使用者要求）
// 框固定直式 4:5（和官網卡片、詳情一樣），照片可以拖曳移動、用滑桿或滾輪縮放；原圖不裁切，只記位置
export const CENTER: CoverCrop = { x: 0.5, y: 0.5, z: 1 };

export default function CoverCropper({
  src,
  crop,
  onChange,
  onPick,
  onRemove,
  emptyText = "＋ 營隊封面照片（直式）",
}: {
  src: string | null;
  crop: CoverCrop;
  onChange: (c: CoverCrop) => void;
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove?: () => void; // 有給才顯示「拿掉照片」
  emptyText?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null); // 原圖大小（算拖曳距離用）
  const drag = useRef<{ px: number; py: number; c: CoverCrop } | null>(null);

  // 照片在框裡（縮放前）多出來的寬高：object-fit: cover 的結果
  function overflow() {
    const el = box.current;
    if (!el || !natural) return null;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const s = Math.max(W / natural.w, H / natural.h);
    return { W, H, O: natural.w * s - W, P: natural.h * s - H };
  }
  // 拖動 dx 像素時對齊點要變多少：畫面上照片左緣 = x × (W − z(W+O))
  function moveBy(c: CoverCrop, dx: number, dy: number): CoverCrop {
    const o = overflow();
    if (!o) return c;
    const kx = o.W - c.z * (o.W + o.O);
    const ky = o.H - c.z * (o.H + o.P);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return {
      ...c,
      x: Math.abs(kx) < 0.5 ? c.x : clamp(c.x + dx / kx),
      y: Math.abs(ky) < 0.5 ? c.y : clamp(c.y + dy / ky),
    };
  }
  const zoomTo = (z: number) => onChange({ ...crop, z: Math.min(COVER_ZOOM_MAX, Math.max(1, Math.round(z * 100) / 100)) });

  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (!src) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, c: crop };
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    onChange(moveBy(d.c, e.clientX - d.px, e.clientY - d.py));
  }
  const up = () => (drag.current = null);
  function key(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 30 : 8;
    const m: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (m[e.key]) {
      e.preventDefault();
      onChange(moveBy(crop, ...m[e.key]));
    } else if (e.key === "+" || e.key === "=") zoomTo(crop.z + 0.1);
    else if (e.key === "-") zoomTo(crop.z - 0.1);
  }

  return (
    <div className="cmp-crop">
      <div
        ref={box}
        className={`cmp-crop-box ${src ? "has" : ""}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={(e) => src && zoomTo(crop.z - e.deltaY * 0.002)}
        onKeyDown={key}
        tabIndex={src ? 0 : -1}
        role={src ? "application" : undefined}
        aria-label={src ? "封面位置：拖曳或用方向鍵移動照片，＋／－縮放" : undefined}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" draggable={false} style={cropStyle(crop)} onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        ) : (
          <span className="ph-empty">{emptyText}</span>
        )}
        {src && <span className="cmp-crop-tip" aria-hidden="true">拖曳移動</span>}
      </div>
      <div className="cmp-crop-tools">
        {src && (
          <label className="cmp-crop-zoom">
            <span aria-hidden="true">－</span>
            <input type="range" min={1} max={COVER_ZOOM_MAX} step={0.01} value={crop.z} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="縮放" />
            <span aria-hidden="true">＋</span>
          </label>
        )}
        <span className="cmp-crop-btns">
          <label className="btn btn-sm">
            {src ? "換照片" : "選擇照片"}
            <input type="file" name="picker" accept="image/*" onChange={onPick} className="sr-only" />
          </label>
          {src && (crop.x !== 0.5 || crop.y !== 0.5 || crop.z !== 1) && (
            <button type="button" className="btn btn-sm" onClick={() => onChange(CENTER)}>置中</button>
          )}
          {src && onRemove && (
            <button type="button" className="btn btn-sm" onClick={onRemove}>拿掉照片</button>
          )}
        </span>
        <span className="hint">框的大小和官網一樣；調好按「儲存」。</span>
      </div>
    </div>
  );
}

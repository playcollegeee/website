"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

// 營隊卡片的滑鼠預覽影片（2026-12-08 使用者要求）：
// 電腦版滑鼠移到有設定影片的卡片上，鼠標旁跳出直式影片（靜音自動播放、循環）；滑鼠離開或點卡片就消失。
// 只在有滑鼠的裝置出現（手機、平板沒有 hover）；系統設定「減少動態效果」時不出現。
// 影片用 youtube-nocookie 嵌入（CSP 的 frame-src 有放行），第一次移上去才載入，之後用 postMessage 暫停／繼續。
// 聲音（2026-12-08 使用者要求）：瀏覽器規定「訪客在網頁上點過一次」之後才能自動播放有聲影片（滑鼠移過去不算），
// 所以先靜音；訪客點過頁面（或按卡片上的「開聲音」）後，預覽影片就有聲音。
export type HoverVideoHandle = {
  show: (videoId: string, x: number, y: number, sound: boolean) => void;
  setSound: (sound: boolean) => void;
  move: (x: number, y: number) => void;
  hide: () => void;
};

const W = 220; // 影片寬度（px），高度依 9:16
const H = Math.round((W * 16) / 9);
const GAP = 22; // 和鼠標的距離

const HoverVideo = forwardRef<HoverVideoHandle>(function HoverVideo(_, ref) {
  const box = useRef<HTMLDivElement>(null);
  const frames = useRef<Record<string, HTMLIFrameElement | null>>({});
  const [loaded, setLoaded] = useState<string[]>([]); // 已經載入過的影片（留著，下次移上去馬上播）
  const [active, setActive] = useState<string | null>(null);
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const can = useRef(false);
  const soundRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const set = () => (can.current = mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const cmd = useCallback((id: string, func: "playVideo" | "pauseVideo" | "mute" | "unMute" | "setVolume", args: unknown[] = []) => {
    frames.current[id]?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }, []);
  // 有聲音：解除靜音、音量 100；沒有：靜音
  const applySound = useCallback(
    (id: string) => {
      if (soundRef.current) {
        cmd(id, "unMute");
        cmd(id, "setVolume", [100]);
      } else cmd(id, "mute");
    },
    [cmd],
  );

  const place = useCallback((x: number, y: number) => {
    const el = box.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // 預設放在鼠標右下；右邊放不下就放左邊，上下不超出畫面
    const left = x + GAP + W > vw - 8 ? x - GAP - W : x + GAP;
    const top = Math.min(Math.max(8, y - H / 3), vh - H - 8);
    el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      show(id, x, y, sound) {
        if (!can.current) return;
        soundRef.current = sound;
        place(x, y);
        setLoaded((l) => (l.includes(id) ? l : [...l, id]));
        setActive((cur) => {
          if (cur && cur !== id) cmd(cur, "pauseVideo");
          return id;
        });
        applySound(id);
        cmd(id, "playVideo");
      },
      setSound(sound) {
        soundRef.current = sound;
        setActive((cur) => {
          if (cur) applySound(cur);
          return cur;
        });
      },
      move(x, y) {
        if (can.current) place(x, y);
      },
      hide() {
        setActive((cur) => {
          if (cur) cmd(cur, "pauseVideo");
          return null;
        });
      },
    }),
    [cmd, place, applySound],
  );

  if (loaded.length === 0) return <div ref={box} className="cp-hv" aria-hidden="true" />;

  return (
    <div ref={box} className={`cp-hv ${active ? "on" : ""}`} style={{ width: W, height: H }} aria-hidden="true">
      {loaded.map((id) => (
        <div key={id} className={`cp-hv-item ${active === id ? "on" : ""} ${ready[id] ? "ready" : ""}`}>
          <iframe
            ref={(el) => {
              frames.current[id] = el;
            }}
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&playsinline=1&rel=0&modestbranding=1&disablekb=1&iv_load_policy=3&enablejsapi=1`}
            title="營隊預覽影片"
            tabIndex={-1}
            allow="autoplay; encrypted-media"
            onLoad={() => {
              setReady((r) => ({ ...r, [id]: true }));
              // 載入時滑鼠已經離開的話，先暫停
              setActive((cur) => {
                if (cur !== id) cmd(id, "pauseVideo");
                else applySound(id);
                return cur;
              });
            }}
          />
        </div>
      ))}
    </div>
  );
});

export default HoverVideo;

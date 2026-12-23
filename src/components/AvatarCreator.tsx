"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_RECIPE, JOBS, JOB_IDS, loadAtlas, readSave, type Atlas, type Recipe, type Save } from "@/lib/avatar";
import { Hero } from "@/components/AvatarSprite";

// 首頁角色試玩的「遊戲標題畫面」（2026-12-23 改版）：按下開始，打開全螢幕創角遊戲 AvatarGame。
// 素材是玩學院 RPG 專案已核可的圖層；角色只存部件編號在瀏覽器 localStorage，不會上傳。

const loadGame = () => import("@/components/AvatarGame");
const AvatarGame = dynamic(loadGame, { ssr: false });

const SAMPLE = (job: Recipe["job"]): Recipe => ({ ...DEFAULT_RECIPE, ...JOBS[job].look, job, equip: { weapon: { machinist: "LEGO_BEAM", artificer: "FILAMENT_SPOOL", colorist: "MAGIC_BRUSH" }[job] } });

export default function AvatarCreator({ trial = false }: { trial?: boolean }) {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [save, setSave] = useState<Save | null>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);

  // 這一區在首頁最下面，快捲到時才下載場景、圖集與遊戲程式
  useEffect(() => {
    setSave(readSave());
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setNear(true);
        loadAtlas().then(setAtlas, () => {});
        void loadGame();
      },
      { rootMargin: "800px" },
    );
    if (rootRef.current) io.observe(rootRef.current);
    return () => io.disconnect();
  }, []);

  const mine = save?.done ? save : null;
  const cast = mine ? [mine.recipe] : [JOB_IDS[0], JOB_IDS[2], JOB_IDS[1]].map(SAMPLE);

  return (
    <div className={near ? "rpg-title near" : "rpg-title"} ref={rootRef}>
      <div className="rpg-title-cast" aria-hidden="true">
        {cast.map((r, i) => (
          <div key={`${r.job}${i}`} className={mine ? "solo" : ""}>
            <Hero atlas={atlas} recipe={r} phase={i * 3} />
          </div>
        ))}
      </div>
      <div className="rpg-title-ui">
        <p className="rpg-logo">
          <small>玩學院 RPG</small>
          {mine ? `歡迎回來，${mine.name || "冒險者"}` : "創造你的角色"}
        </p>
        <button ref={startRef} type="button" className="rpg-start" onClick={() => setPlaying(true)}>
          {mine ? "繼續冒險" : "開始遊戲"}
        </button>
      </div>
      {playing && (
        <AvatarGame
          trial={trial}
          onClose={() => {
            setPlaying(false);
            setSave(readSave());
            startRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

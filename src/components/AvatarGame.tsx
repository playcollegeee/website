"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import "./avatar-game.css";
import { FOOT, Hero, Look, Part, VIEW, type Box } from "@/components/AvatarSprite";
import {
  BROWS, EYES, EYE_COLORS, HAIRS, HAIR_COLORS, ITEMS, JOBS, JOB_IDS, LESSONS, MOODS, SKINS, SLOTS,
  cleanRecipe, compose, loadAtlas, readSave, unlocked, writeSave, type Atlas, type Item, type Job, type Recipe, type Save, type Slot,
} from "@/lib/avatar";
import { playSound, type Sound } from "@/lib/rpgSound";

// 全螢幕創角遊戲：選職業 → 捏造型 → 換裝備（上課拿寶物）→ 取名登場。
// 場景、角色、視窗都在這裡；圖層合成在 src/lib/avatar.ts。轉職造型只顯示剪影，不在官網露出。

const HEAD: Box = { x: 36, y: 15, w: 56, h: 50 };
const FACE: Box = { x: 47, y: 34, w: 32, h: 26 };
// 背景圖尺寸與廣場圓環的站立點
const BG = { w: 1680, h: 944, x: 840, y: 785 };

const STEPS = ["選擇職業", "打造外貌", "挑選裝備", "冒險登場"];
type LookKey = "hair" | "hairColor" | "skin" | "eyes" | "eyeColor" | "brow" | "mood";
type Option = { id: string; label?: string; color?: string };
const LOOKS: { key: LookKey; label: string; list: Option[]; box?: Box; extra?: Partial<Recipe> }[] = [
  { key: "hair", label: "髮型", list: HAIRS, box: HEAD, extra: { mood: "normal" } },
  { key: "hairColor", label: "髮色", list: HAIR_COLORS },
  { key: "skin", label: "膚色", list: SKINS },
  { key: "eyes", label: "眼型", list: EYES, box: FACE, extra: { mood: "normal", hair: "06" } },
  { key: "eyeColor", label: "眼色", list: EYE_COLORS },
  { key: "brow", label: "眉毛", list: BROWS, box: FACE, extra: { mood: "normal", hair: "06" } },
  { key: "mood", label: "表情", list: MOODS, box: HEAD },
];
const iconOf = (it: Item) => (it.slot === "back" ? `backB:${it.id}` : it.slot === "weapon" ? `icon:${it.id}` : `${it.slot}:${it.id}`);
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

export default function AvatarGame({ trial, onClose }: { trial: boolean; onClose: () => void }) {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [failed, setFailed] = useState(false);
  const [save, setSave] = useState<Save>(readSave);
  const [step, setStep] = useState(() => (save.done ? 3 : 0));
  const [born, setBorn] = useState(save.done); // 第 4 步：已按下「登場」
  const [look, setLook] = useState<LookKey>("hair");
  const [slot, setSlot] = useState<Slot>("weapon");
  const [prize, setPrize] = useState<Item[] | "next" | null>(null); // 寶物視窗
  const [fx, setFx] = useState(0); // 換裝閃光，每次 +1
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  const { recipe, name, lesson, tryAll } = save;
  const job = JOBS[recipe.job];
  const cat = LOOKS.find((l) => l.key === look)!;

  const sfx = (s: Sound) => {
    if (!save.mute) playSound(s);
  };
  const patch = (p: Partial<Save>) => setSave((s) => ({ ...s, ...p }));
  const load = () => {
    setFailed(false);
    loadAtlas().then(setAtlas, () => setFailed(true));
  };

  useEffect(() => {
    const d = dialogRef.current!;
    if (!d.open) d.showModal();
    load();
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden"; // 遊戲開著時，後面的網頁不捲動
    return () => {
      html.style.overflow = before;
    };
  }, []);
  useEffect(() => writeSave(save), [save]);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0; // 不用 scrollTo：新版 Chrome 會回傳 Promise，被當成清除函式會出錯
  }, [step, look, slot]);
  useLayoutEffect(() => {
    const el = stageRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 場景排版：角色用整數倍（高解析螢幕可半倍）放大，背景縮放到圓環中心剛好在腳下
  const scene = useMemo(() => {
    const { w, h } = size;
    if (!w || !h) return null;
    const unit = window.devicePixelRatio >= 2 ? 0.5 : 1;
    const scale = Math.max(1, Math.floor(Math.min((h - (h < 520 ? 104 : 150)) / VIEW.h, (w * 0.92) / VIEW.w) / unit) * unit);
    const cx = w / 2;
    const cy = h - (h < 520 ? 60 : 92); // 下面留給名牌與左右切換
    const s = Math.max(cx / BG.x, (w - cx) / (BG.w - BG.x), cy / BG.y, (h - cy) / (BG.h - BG.y), (VIEW.h * scale) / 560);
    return { scale, cx, cy, bg: { width: BG.w * s, height: BG.h * s, left: cx - BG.x * s, top: cy - BG.y * s } as CSSProperties };
  }, [size]);
  const place = (scale: number, dx = 0, dy = 0): CSSProperties =>
    scene ? { width: VIEW.w * scale, height: VIEW.h * scale, left: scene.cx + dx - VIEW.w * scale * FOOT.x, top: scene.cy + dy - VIEW.h * scale * FOOT.y } : { display: "none" };

  /* ---------- 操作 ---------- */
  function go(n: number) {
    sfx(n > step ? "next" : "back");
    setStep(n);
    if (n === 3) setBorn(false);
  }
  function changeJob(k: Job) {
    if (k === recipe.job) return;
    sfx("pick");
    patch({ recipe: cleanRecipe({ ...recipe, ...(save.touched ? {} : JOBS[k].look), job: k, battle: true }, lesson, tryAll) });
  }
  function changeLook(id: string) {
    sfx("pick");
    setFx((n) => n + 1);
    patch({ recipe: { ...recipe, [look]: id }, touched: true });
  }
  function turn(d: number) {
    if (step === 0) changeJob(JOB_IDS[(JOB_IDS.indexOf(recipe.job) + d + JOB_IDS.length) % JOB_IDS.length]);
    if (step === 1) changeLook(cat.list[(cat.list.findIndex((o) => o.id === recipe[look]) + d + cat.list.length) % cat.list.length].id);
  }
  function wear(it: Item) {
    const off = recipe.equip[it.slot] === it.id && it.slot !== "weapon";
    sfx(off ? "back" : "pick");
    setFx((n) => n + 1);
    patch({ recipe: { ...recipe, equip: { ...recipe.equip, [it.slot]: off ? undefined : it.id }, battle: it.slot === "weapon" || recipe.battle } });
  }
  function attendClass() {
    const n = lesson + 1;
    const got = ITEMS.filter((it) => it.at === n && (!it.job || it.job === recipe.job));
    const equip = { ...recipe.equip };
    for (const it of got) equip[it.slot] = it.id;
    patch({ lesson: n, recipe: cleanRecipe({ ...recipe, equip }, n, tryAll) });
    if (got.length) {
      sfx("item");
      setSlot(got[0].slot);
      setPrize(got);
    } else if (n === LESSONS) {
      sfx("fanfare");
      setPrize("next");
    } else sfx("move");
  }
  function restart() {
    sfx("back");
    patch({ lesson: 0, tryAll: false, recipe: cleanRecipe(recipe, 0, false) });
  }
  function toggleTryAll(on: boolean) {
    sfx(on ? "item" : "back");
    patch({ tryAll: on, recipe: cleanRecipe(recipe, lesson, on) });
  }
  function randomize() {
    sfx("pick");
    setFx((n) => n + 1);
    if (step === 2) {
      const equip: Recipe["equip"] = {};
      for (const { id } of SLOTS) {
        const own = ITEMS.filter((it) => it.slot === id && unlocked(it, recipe.job, lesson, tryAll));
        if (own.length && (id === "weapon" || Math.random() < 0.6)) equip[id] = pick(own).id;
      }
      patch({ recipe: { ...recipe, equip } });
    } else {
      patch({
        touched: true,
        recipe: { ...recipe, skin: pick(SKINS).id, hair: pick(HAIRS).id, hairColor: pick(HAIR_COLORS).id, eyes: pick(EYES).id, eyeColor: pick(EYE_COLORS).id, brow: pick(BROWS).id, mood: pick(MOODS).id },
      });
    }
  }
  function debut() {
    sfx("fanfare");
    setBorn(true);
    setFx((n) => n + 1);
    patch({ done: true, name: name.trim(), recipe: { ...recipe, battle: true } });
  }
  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "INPUT" || prize) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      if (step > 1) return;
      e.preventDefault();
      turn(e.key === "ArrowRight" ? 1 : -1);
    }
  }

  // 冒險者證：場景＋角色＋名牌，關閉平滑保持像素銳利
  async function download() {
    if (!atlas) return;
    const c = document.createElement("canvas");
    c.width = 1080;
    c.height = 1350;
    const ctx = c.getContext("2d")!;
    const bg = await new Promise<HTMLImageElement | null>((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = "/avatar/stage-v2.webp";
    });
    await document.fonts.load("64px 'PC Pixel Name'", name).catch(() => null);
    ctx.fillStyle = "#1b1838";
    ctx.fillRect(0, 0, 1080, 1350);
    const s = 1.52;
    if (bg) ctx.drawImage(bg, 540 - BG.x * s, Math.max(1010 - BG.y * s, 1350 - BG.h * s), BG.w * s, BG.h * s);
    ctx.fillStyle = "rgba(20,14,40,0.4)";
    ctx.beginPath();
    ctx.ellipse(540, 1012, 210, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(compose(atlas, recipe), VIEW.x, VIEW.y, VIEW.w, VIEW.h, 540 - VIEW.w * 7 * FOOT.x, 1012 - VIEW.h * 7 * FOOT.y, VIEW.w * 7, VIEW.h * 7); // 7 倍：頭頂剛好在學院招牌下面
    ctx.fillStyle = "#1b1838";
    ctx.fillRect(60, 1080, 960, 210);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#fbc20f";
    ctx.strokeRect(72, 1092, 936, 186);
    ctx.textAlign = "center";
    ctx.fillStyle = "#fbc20f";
    ctx.font = "64px 'PC Pixel', 'PC Pixel Name', sans-serif";
    ctx.fillText(name || "冒險者", 540, 1175);
    ctx.fillStyle = "#fff";
    ctx.font = "32px 'PC Pixel', 'PC Pixel Name', sans-serif";
    ctx.fillText(`${job.name}　玩學院 playcollegeee.com`, 540, 1238);
    const a = document.createElement("a");
    a.download = `玩學院角色-${job.name}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
  }

  /* ---------- 畫面 ---------- */
  const order = JOB_IDS.indexOf(recipe.job);
  const current = cat.list.findIndex((o) => o.id === recipe[look]);
  const slotItems = ITEMS.filter((it) => it.slot === slot && (it.slot !== "weapon" || it.job === recipe.job));
  const upcoming = ITEMS.filter((it) => it.at !== undefined && it.at > lesson && (!it.job || it.job === recipe.job)).sort((a, b) => a.at! - b.at!)[0];
  const showRays = step === 3 && born;

  return (
    <dialog
      ref={dialogRef}
      className="rpg"
      aria-label="創造你的角色"
      style={{ ["--job" as string]: job.color }}
      onKeyDown={onKey}
      onCancel={(e) => {
        e.preventDefault();
        if (prize) setPrize(null);
        else onClose();
      }}
    >
      <div className="rpg-stage" ref={stageRef}>
        <div className="rpg-bg" style={scene?.bg} />
        <div className="rpg-shade" />
        {showRays && scene && <div className="rpg-rays" style={{ left: scene.cx, top: scene.cy - VIEW.h * scene.scale * 0.5 }} />}
        <div className="rpg-motes" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>

        {scene && step === 0 &&
          // 三個職業站在廣場上，選到的站到前面
          JOB_IDS.map((k, i) => {
            const on = k === recipe.job;
            const side = (i - order + 3) % 3 === 1 ? 1 : -1;
            const small = Math.max(1, Math.round(scene.scale * 0.56));
            const style = on ? place(scene.scale) : place(small, side * Math.min(size.w * 0.34, VIEW.w * scene.scale * 0.72), -scene.scale * 22);
            const r = cleanRecipe({ ...recipe, ...(save.touched ? {} : JOBS[k].look), job: k, battle: true, equip: on ? recipe.equip : {} }, on ? lesson : 0, on && tryAll);
            return (
              <button key={k} type="button" tabIndex={-1} aria-hidden="true" className={`rpg-hero ${on ? "on" : "off"}`} style={style} onClick={() => changeJob(k)}>
                <Hero atlas={atlas} recipe={r} phase={i * 5} />
              </button>
            );
          })}
        {scene && step > 0 && (
          // 裝備欄那一步，窄螢幕往左讓一點，武器才不會被右邊格子蓋住
          <div className="rpg-hero on" style={place(scene.scale, step === 2 && size.w < 620 ? -5 * scene.scale : 0)}>
            <div key={fx} className={fx ? "rpg-pop" : ""}>
              <Hero atlas={atlas} recipe={recipe} label={`${name || "你的角色"}，${job.name}`} />
            </div>
            {fx > 0 && <div key={`s${fx}`} className="rpg-spark" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 36}deg` }} />)}</div>}
          </div>
        )}

        {step < 2 && (
          <div className="rpg-pick">
            <button type="button" className="rpg-arrow left" aria-label="上一個" onClick={() => turn(-1)} />
            <p className="rpg-plate" aria-live="polite">
              {step === 0 ? job.name : <>{cat.list[current].label ?? `${cat.label} ${current + 1}`} <small>{current + 1}／{cat.list.length}</small></>}
            </p>
            <button type="button" className="rpg-arrow right" aria-label="下一個" onClick={() => turn(1)} />
          </div>
        )}
        {step === 2 &&
          SLOTS.map((s, i) => {
            const it = ITEMS.find((x) => x.id === recipe.equip[s.id]);
            return (
              <button key={s.id} type="button" className={`rpg-slot ${i < 3 ? "l" : "r"} n${i % 3} ${slot === s.id ? "on" : ""}`} aria-pressed={slot === s.id} aria-label={`${s.label}：${it?.label ?? "沒有裝備"}`} onClick={() => { sfx("move"); setSlot(s.id); }}>
                {it ? <Part atlas={atlas} name={iconOf(it)} /> : null}
                <small>{s.label}</small>
              </button>
            );
          })}
        {showRays && <p className="rpg-debut"><small>{job.name}</small>{name || "冒險者"} 登場！</p>}

        {!atlas && <div className="rpg-wait">{failed ? <button type="button" className="rpg-btn" onClick={load}>載入失敗，再試一次</button> : "讀取中…"}</div>}
      </div>

      <header className="rpg-top">
        <ol>
          {STEPS.map((s, i) => (
            <li key={s} className={i === step ? "on" : i < step ? "past" : ""} aria-current={i === step ? "step" : undefined}>
              <button type="button" onClick={() => i !== step && go(i)}><b>{i + 1}</b><span>{s}</span></button>
            </li>
          ))}
        </ol>
        <button type="button" className="rpg-mini" aria-pressed={!save.mute} onClick={() => patch({ mute: !save.mute })}>音效</button>
        <button type="button" className="rpg-mini" onClick={onClose}>離開</button>
      </header>

      <section className="rpg-win" aria-label={STEPS[step]}>
        <div className="rpg-body" ref={bodyRef}>
          {step === 0 && (
            <>
              <h2>{job.name}<em>{job.style}</em></h2>
              <p className="rpg-talk">{job.intro}</p>
              <dl className="rpg-info">
                <div><dt>主修課程</dt><dd>{job.major}</dd></div>
                <div><dt>初始武器</dt><dd>{ITEMS.find((it) => it.slot === "weapon" && it.job === recipe.job && it.at === 0)!.label}</dd></div>
                <div><dt>未來轉職</dt><dd>{job.next}</dd></div>
              </dl>
              <Menu label="職業">
                {JOB_IDS.map((k) => (
                  <button key={k} type="button" className={recipe.job === k ? "on" : ""} aria-pressed={recipe.job === k} onClick={() => changeJob(k)}>{JOBS[k].name}</button>
                ))}
              </Menu>
            </>
          )}

          {step === 1 && (
            <>
              <Menu label="外貌項目">
                {LOOKS.map((l) => (
                  <button key={l.key} type="button" className={look === l.key ? "on" : ""} aria-pressed={look === l.key} onClick={() => { sfx("move"); setLook(l.key); }}>{l.label}</button>
                ))}
              </Menu>
              <div className={`rpg-grid ${cat.box ? "" : "colors"}`}>
                {cat.list.map((o, i) => (
                  <button key={o.id} type="button" className={recipe[look] === o.id ? "on" : ""} aria-pressed={recipe[look] === o.id} aria-label={o.label ?? `${cat.label} ${i + 1}`} onClick={() => changeLook(o.id)}>
                    {cat.box ? <Look atlas={atlas} recipe={{ ...recipe, battle: false, equip: {}, ...cat.extra, [look]: o.id }} box={cat.box} /> : <i style={{ background: o.color }} />}
                    {o.label && <small>{o.label}</small>}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="rpg-class">
                <div className="rpg-exp" role="img" aria-label={`第 1 期已上 ${lesson} 堂，共 ${LESSONS} 堂`}>{Array.from({ length: LESSONS }, (_, i) => <i key={i} className={i < lesson ? "on" : ""} />)}</div>
                <p>第 1 期 {lesson}／{LESSONS} 堂{upcoming && <><br />下個寶物在第 {upcoming.at} 堂</>}</p>
                {lesson < LESSONS ? <button type="button" className="rpg-btn gold" onClick={attendClass}>上一堂課</button> : <button type="button" className="rpg-btn" onClick={restart}>重新開始</button>}
              </div>
              <h3>{SLOTS.find((x) => x.id === slot)!.label}<small>點角色兩旁的格子換部位</small></h3>
              <div className="rpg-grid">
                {slotItems.map((it) => {
                  const open = unlocked(it, recipe.job, lesson, tryAll);
                  const on = recipe.equip[it.slot] === it.id;
                  const how = it.note ?? (it.job && it.job !== recipe.job ? `${JOBS[it.job].name}` : `第 ${it.at} 堂`);
                  return (
                    <button key={it.id} type="button" className={on ? "on" : ""} disabled={!open} aria-pressed={on} onClick={() => wear(it)}>
                      <Part atlas={atlas} name={iconOf(it)} className="ic" />
                      <small>{it.label}</small>
                      {!open && <em>{how}</em>}
                    </button>
                  );
                })}
              </div>
              <label className="rpg-all"><input type="checkbox" checked={tryAll} onChange={(e) => toggleTryAll(e.target.checked)} />打開所有寶箱（全部試穿）</label>
              <p className="rpg-note">再點一次裝備就能脫下。解鎖堂數是試玩用的示意規則。</p>
            </>
          )}

          {step === 3 && !born && (
            <form id="rpg-name" onSubmit={(e) => { e.preventDefault(); debut(); }}>
              <h2>幫你的角色取個名字</h2>
              <input className="rpg-input" value={name} maxLength={8} onChange={(e) => patch({ name: e.target.value })} placeholder="小創客" aria-label="角色暱稱" autoComplete="off" />
              <p className="rpg-talk">取一個帥氣的暱稱，不要用真實姓名。</p>
              <p className="rpg-note">暱稱和角色只存在這台裝置的瀏覽器裡，不會上傳。</p>
            </form>
          )}
          {step === 3 && born && (
            <>
              <h2>冒險準備完成！</h2>
              <p className="rpg-talk">{name || "冒險者"}的旅程，從玩學院的第一堂課開始。</p>
              <div className="rpg-next">
                <Part atlas={atlas} name={`sil:${recipe.job}`} label={`${job.next}的剪影`} />
                <p>完成第 1 期，就能挑戰轉職<strong>{job.next}</strong></p>
              </div>
              <div className="rpg-end">
                <button type="button" className="rpg-btn gold" onClick={() => { sfx("pick"); void download(); }}>存成圖片</button>
                <Link className="rpg-btn" href={trial ? `/contact?type=trial&major=${job.majorKey}` : "/courses"} onClick={onClose}>{trial ? "預約試聽" : "看主修課程"}</Link>
              </div>
            </>
          )}
        </div>
        <footer>
          {step > 0 && <button type="button" className="rpg-btn" onClick={() => go(born && step === 3 ? 1 : step - 1)}>{born && step === 3 ? "再改造型" : "返回"}</button>}
          {(step === 1 || step === 2) && <button type="button" className="rpg-btn" onClick={randomize}>隨機</button>}
          {step === 0 && <button type="button" className="rpg-btn gold" onClick={() => go(1)}>就選{job.name}</button>}
          {(step === 1 || step === 2) && <button type="button" className="rpg-btn gold" onClick={() => go(step + 1)}>下一步</button>}
          {step === 3 && !born && <button type="submit" form="rpg-name" className="rpg-btn gold">登場！</button>}
          {step === 3 && born && <button type="button" className="rpg-btn" onClick={() => go(2)}>換裝備</button>}
        </footer>
      </section>

      {prize && (
        <div className="rpg-prize" role="alertdialog" aria-label="獲得寶物" onClick={() => setPrize(null)}>
          <div className="rpg-rays" />
          <div className="rpg-prize-box">
            {prize === "next" ? <Part atlas={atlas} name={`sil:${recipe.job}`} /> : prize.map((it) => <Part key={it.id} atlas={atlas} name={iconOf(it)} />)}
          </div>
          <p>{prize === "next" ? <>第 1 期完成！<strong>可以挑戰轉職「{job.next}」</strong></> : <>第 {lesson} 堂課完成！<strong>獲得「{prize.map((p) => p.label).join("、")}」</strong></>}</p>
          <button type="button" className="rpg-btn gold" autoFocus onClick={() => setPrize(null)}>{prize === "next" ? "太棒了" : "穿上去"}</button>
        </div>
      )}
    </dialog>
  );
}

function Menu({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rpg-menu" role="group" aria-label={label}>{children}</div>;
}

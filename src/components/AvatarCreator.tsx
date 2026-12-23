"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { burstConfetti } from "@/lib/confetti";
import {
  BROWS, DEFAULT_RECIPE, EYES, EYE_COLORS, HAIRS, HAIR_COLORS, ITEMS, JOBS, JOB_IDS, LESSONS, MOODS, SKINS, SLOTS,
  cleanRecipe, compose, loadAtlas, unlocked, type Atlas, type Item, type Job, type Recipe, type Slot,
} from "@/lib/avatar";

// 角色試玩（2026-12-23 改版）：換成玩學院 RPG 專案已核可的紙娃娃與裝備圖層。
// 選職業 → 捏外觀 → 換裝備 → 一堂一堂上課解鎖。角色只存一份「配方」（部件編號），圖層合成在 src/lib/avatar.ts。
// 轉職後的造型只顯示剪影，不在官網露出。暱稱與配方只存在瀏覽器 localStorage，不會上傳。

const STORE = "pc_avatar_v2";
// 角色在 128×128 原生格裡實際用到的範圍（含武器與符號）
const VIEW = { x: 22, y: 10, w: 90, h: 108 };
type Box = typeof VIEW;
const HEAD: Box = { x: 36, y: 15, w: 56, h: 50 };
const FACE: Box = { x: 47, y: 34, w: 32, h: 26 };

const TABS = [
  { id: "job", label: "職業" },
  { id: "body", label: "髮型膚色" },
  { id: "face", label: "眼睛表情" },
  { id: "gear", label: "裝備" },
  { id: "grow", label: "上課解鎖" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** 把來源畫布的一塊畫到固定大小的小畫布（像素不平滑） */
function Pixel({ src, box, className, label }: { src: CanvasImageSource | null; box: Box; className?: string; label?: string }) {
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
function Part({ atlas, name, className, label }: { atlas: Atlas | null; name: string; className?: string; label?: string }) {
  const r = atlas?.map[name];
  return <Pixel src={r && atlas ? atlas.img : null} box={{ x: r?.[0] ?? 0, y: r?.[1] ?? 0, w: r?.[2] ?? 32, h: r?.[3] ?? 32 }} className={className} label={label} />;
}

const iconOf = (it: Item) => (it.slot === "back" ? `backB:${it.id}` : it.slot === "weapon" ? `icon:${it.id}` : `${it.slot}:${it.id}`);

export default function AvatarCreator({ trial = false }: { trial?: boolean }) {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false); // 已讀過瀏覽器存檔
  const [recipe, setRecipe] = useState<Recipe>(DEFAULT_RECIPE);
  const [name, setName] = useState("小創客");
  const [lesson, setLesson] = useState(0);
  const [tryAll, setTryAll] = useState(false);
  const [tab, setTab] = useState<Tab>("job");
  const [toast, setToast] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const job = JOBS[recipe.job];
  const sprite = useMemo(() => (atlas ? compose(atlas, recipe) : null), [atlas, recipe]);

  function load() {
    setFailed(false);
    loadAtlas().then(setAtlas, () => setFailed(true));
  }

  // 讀瀏覽器存檔；這一區在首頁最下面，快捲到時才下載圖集
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (s) {
        const n = Math.min(LESSONS, Math.max(0, Math.floor(Number(s.lesson)) || 0));
        setLesson(n);
        setTryAll(!!s.tryAll);
        setRecipe(cleanRecipe(s.recipe, n, !!s.tryAll));
        if (typeof s.name === "string") setName(s.name.slice(0, 8));
      }
    } catch {
      // 存檔壞掉或瀏覽器不給存：用預設角色
    }
    setReady(true);
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          io.disconnect();
          load();
        }
      },
      { rootMargin: "800px" },
    );
    if (rootRef.current) io.observe(rootRef.current);
    return () => {
      io.disconnect();
      clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ recipe, name, lesson, tryAll }));
    } catch {
      // 無痕模式等情況存不了，不影響試玩
    }
  }, [ready, recipe, name, lesson, tryAll]);

  const set = (p: Partial<Recipe>) => setRecipe((r) => ({ ...r, ...p }));

  function say(msg: string) {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3600);
  }

  function changeJob(k: Job) {
    setRecipe((r) => cleanRecipe({ ...r, job: k }, lesson, tryAll));
  }

  function wear(slot: Slot, id: string | undefined) {
    setRecipe((r) => ({ ...r, equip: { ...r.equip, [slot]: id }, battle: slot === "weapon" ? true : r.battle }));
  }

  // 換到第 n 堂：往前就把新拿到的裝備直接穿上，往回就收起還沒拿到的
  function goLesson(n: number) {
    const got = n > lesson ? ITEMS.filter((it) => it.at !== undefined && it.at > lesson && it.at <= n && (!it.job || it.job === recipe.job)) : [];
    const equip = { ...recipe.equip };
    if (!tryAll) for (const it of got) equip[it.slot] = it.id;
    setLesson(n);
    setRecipe(cleanRecipe({ ...recipe, equip }, n, tryAll));
    if (!got.length && !(n === LESSONS && lesson < LESSONS)) {
      setToast("");
      return;
    }
    const msg = got.length ? `第 ${n} 堂！獲得${got.length > 2 ? ` ${got.length} 件新裝備` : `「${got.map((g) => g.label).join("、")}」`}` : `完成第 1 期！可以挑戰轉職「${job.next}」`;
    say(got.length && n === LESSONS ? `${msg}　★ 可以挑戰轉職「${job.next}」` : msg);
    const r = stageRef.current?.getBoundingClientRect();
    if (r) burstConfetti(r.left + r.width / 2, r.top + r.height / 3, 60);
  }

  function toggleTryAll(on: boolean) {
    setTryAll(on);
    setRecipe((r) => cleanRecipe(r, lesson, on));
  }

  function randomize() {
    const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
    const equip: Recipe["equip"] = {};
    for (const { id: slot } of SLOTS) {
      const own = ITEMS.filter((it) => it.slot === slot && unlocked(it, recipe.job, lesson, tryAll));
      if (own.length && (slot === "weapon" || Math.random() < 0.6)) equip[slot] = pick(own).id;
    }
    set({
      skin: pick(SKINS).id, hair: pick(HAIRS).id, hairColor: pick(HAIR_COLORS).id,
      eyes: pick(EYES).id, eyeColor: pick(EYE_COLORS).id, brow: pick(BROWS).id, mood: pick(MOODS).id, equip,
    });
  }

  // 存成圖片（關閉平滑，保持像素銳利）
  function download() {
    if (!sprite) return;
    const c = document.createElement("canvas");
    c.width = 720;
    c.height = 900;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, 900);
    g.addColorStop(0, "#1e1a2e");
    g.addColorStop(1, "#3a2f4e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 720, 900);
    ctx.fillStyle = job.color + "55";
    ctx.beginPath();
    ctx.ellipse(360, 330, 260, 260, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(342, 636, 150, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 90, 6, VIEW.w * 6, VIEW.h * 6);
    ctx.fillStyle = "rgba(14,12,24,0.92)";
    ctx.fillRect(30, 680, 660, 140);
    ctx.strokeStyle = "#fbc20f";
    ctx.lineWidth = 5;
    ctx.strokeRect(30, 680, 660, 140);
    ctx.fillStyle = "#fbc20f";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText(name || "我的角色", 60, 742);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(`${job.name}・${job.role}`, 60, 792);
    ctx.fillStyle = job.color;
    ctx.fillRect(0, 850, 720, 50);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("玩學院 Play Collegeee・playcollegeee.com", 360, 884);
    const a = document.createElement("a");
    a.download = `玩學院角色-${job.name}.png`;
    a.href = c.toDataURL("image/png");
    a.click();
  }

  function onTabKey(e: KeyboardEvent) {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + d + TABS.length) % TABS.length].id;
    setTab(next);
    document.getElementById(`ac-tab-${next}`)?.focus();
  }

  const nextItem = ITEMS.filter((it) => it.at !== undefined && it.at > lesson && (!it.job || it.job === recipe.job)).sort((a, b) => a.at! - b.at!)[0];
  const status = tryAll
    ? "全部試穿中，盡量搭配看看"
    : nextItem
      ? `第 ${nextItem.at} 堂可以拿到「${nextItem.label}」`
      : lesson < LESSONS
        ? `完成 ${LESSONS} 堂就能挑戰轉職`
        : `可以挑戰轉職「${job.next}」了`;

  const swatches = (label: string, list: { id: string; label?: string; color: string }[], value: string, key: "skin" | "hairColor" | "eyeColor") => (
    <Field label={label}>
      <div className="ac-row">
        {list.map((s) => (
          <button key={s.id} type="button" className={`ac-swatch ${value === s.id ? "on" : ""}`} style={{ background: s.color }} aria-label={s.label ? `${label}：${s.label}` : `${label} ${Number(s.id)}`} aria-pressed={value === s.id} onClick={() => set({ [key]: s.id })} />
        ))}
      </div>
    </Field>
  );

  const looks = (label: string, list: { id: string; label: string }[], key: "hair" | "eyes" | "brow" | "mood", box: Box, extra: Partial<Recipe>) => (
    <Field label={label}>
      <div className="ac-looks">
        {list.map((o) => (
          <button key={o.id} type="button" className={`ac-look ${recipe[key] === o.id ? "on" : ""}`} aria-pressed={recipe[key] === o.id} onClick={() => set({ [key]: o.id })}>
            <Look atlas={atlas} recipe={{ ...recipe, battle: false, equip: {}, ...extra, [key]: o.id }} box={box} />
            <small>{o.label}</small>
          </button>
        ))}
      </div>
    </Field>
  );

  return (
    <div className="ac" ref={rootRef} style={{ ["--ac" as string]: job.color }}>
      <div className="ac-stage" ref={stageRef}>
        <div className="ac-sprite">
          <Pixel src={sprite} box={VIEW} label={`${name || "我的角色"}，${job.name}`} />
          {!atlas && (
            <p className="ac-loading">
              {failed ? <button type="button" className="btn btn-sm" onClick={load}>載入失敗，再試一次</button> : "角色準備中…"}
            </p>
          )}
        </div>
        <div className="ac-side">
          <div className="ac-dialog">
            <strong>{name || "我的角色"}</strong>
            <span>{job.name}・{job.role}</span>
            <p role="status" aria-live="polite" className={toast ? "hot" : ""}>▶ {toast || status}</p>
          </div>
          <div className="ac-tools">
            <button type="button" className="ac-tool" onClick={() => set({ battle: !recipe.battle })}><i>{recipe.battle ? "收起" : "拿起"}</i><i>武器</i></button>
            <button type="button" className="ac-tool" onClick={randomize}><i>隨機</i><i>搭配</i></button>
            <button type="button" className="ac-tool" onClick={download} disabled={!sprite}><i>存成</i><i>圖片</i></button>
          </div>
        </div>
      </div>

      <div className="ac-panel">
        <div className="ac-tabs" role="tablist" aria-label="角色設定" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button key={t.id} id={`ac-tab-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} aria-controls="ac-body" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div id="ac-body" className="ac-body" role="tabpanel" aria-labelledby={`ac-tab-${tab}`}>
          {tab === "job" && (
            <>
              <Field label="職業路線">
                <div className="ac-tracks">
                  {JOB_IDS.map((k) => (
                    <button key={k} type="button" className={`ac-track ${recipe.job === k ? "on" : ""}`} style={{ ["--c" as string]: JOBS[k].color }} aria-pressed={recipe.job === k} onClick={() => changeJob(k)}>
                      <Look atlas={atlas} recipe={cleanRecipe({ ...recipe, job: k, battle: true, equip: {} }, 0, false)} box={VIEW} />
                      <strong>{JOBS[k].name}</strong>
                      <small>{JOBS[k].major}</small>
                    </button>
                  ))}
                </div>
              </Field>
              <label className="ac-name">
                角色暱稱
                <input value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="小創客" autoComplete="off" />
              </label>
              <p className="hint">請取一個暱稱，不要填真實姓名。</p>
            </>
          )}

          {tab === "body" && (
            <>
              {swatches("膚色", SKINS, recipe.skin, "skin")}
              {swatches("髮色", HAIR_COLORS, recipe.hairColor, "hairColor")}
              {looks("髮型", HAIRS, "hair", HEAD, { mood: "normal" })}
            </>
          )}

          {tab === "face" && (
            <>
              {swatches("眼睛顏色", EYE_COLORS, recipe.eyeColor, "eyeColor")}
              {looks("眼型", EYES, "eyes", FACE, { mood: "normal", hair: "06" })}
              {looks("眉毛", BROWS, "brow", FACE, { mood: "normal", hair: "06" })}
              {looks("表情", MOODS, "mood", HEAD, {})}
            </>
          )}

          {tab === "gear" && (
            <>
              <label className="ac-all">
                <input type="checkbox" checked={tryAll} onChange={(e) => toggleTryAll(e.target.checked)} />
                <span><strong>全部試穿</strong>　先不管進度，每一件都能穿穿看</span>
              </label>
              {SLOTS.map((s) => (
                <Field key={s.id} label={s.label}>
                  <div className="ac-looks">
                    {ITEMS.filter((it) => it.slot === s.id && (it.slot !== "weapon" || it.job === recipe.job)).map((it) => {
                      const open = unlocked(it, recipe.job, lesson, tryAll);
                      const on = recipe.equip[s.id] === it.id;
                      const how = it.note ?? (it.job && it.job !== recipe.job ? `${JOBS[it.job].name}專屬` : `第 ${it.at} 堂`);
                      return (
                        <button key={it.id} type="button" className={`ac-look ${on ? "on" : ""}`} disabled={!open} aria-pressed={on} onClick={() => wear(s.id, on && s.id !== "weapon" ? undefined : it.id)}>
                          <Part atlas={atlas} name={iconOf(it)} className="ac-icon" />
                          <small>{it.label}</small>
                          {!open && <em>{how}</em>}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              ))}
              <p className="hint">再點一次就能脫下。</p>
            </>
          )}

          {tab === "grow" && (
            <>
              <Field label={`第 1 期・已上 ${lesson} 堂`}>
                <div className="ac-lessons">
                  <button type="button" className="btn btn-sm" onClick={() => goLesson(lesson - 1)} disabled={lesson === 0} aria-label="退回一堂">−</button>
                  <input type="range" min={0} max={LESSONS} value={lesson} onChange={(e) => goLesson(Number(e.target.value))} aria-label="上課堂數" />
                  <button type="button" className="btn btn-sm primary" onClick={() => goLesson(lesson + 1)} disabled={lesson >= LESSONS}>上一堂課</button>
                </div>
              </Field>
              <ol className="ac-road">
                {ITEMS.filter((it) => it.at && (!it.job || it.job === recipe.job))
                  .sort((a, b) => a.at! - b.at!)
                  .map((it) => (
                    <li key={it.id} className={lesson >= it.at! ? "got" : ""}>
                      <Part atlas={atlas} name={iconOf(it)} className="ac-icon" />
                      <strong>{it.label}</strong>
                      <small>{lesson >= it.at! ? "已獲得" : `第 ${it.at} 堂`}</small>
                    </li>
                  ))}
                <li className={`ac-next ${lesson >= LESSONS ? "got" : ""}`}>
                  <Part atlas={atlas} name={`sil:${recipe.job}`} className="ac-sil" label={`${job.next}的剪影`} />
                  <strong>轉職：{job.next}</strong>
                  <small>{lesson >= LESSONS ? "真正的造型，要在教室完成第 1 期才看得到" : `完成 ${LESSONS} 堂後挑戰`}</small>
                </li>
              </ol>
              <p className="hint">這裡是試玩用的示意規則。</p>
            </>
          )}
        </div>

        <div className="ac-foot">
          {trial ? (
            <Link href={`/contact?type=trial&major=${job.majorKey}`} className="btn primary">讓角色真的長大：預約試聽</Link>
          ) : (
            <Link href="/courses" className="btn primary">看這條路線的主修課程</Link>
          )}
          <p className="hint">暱稱與角色只存在這台裝置的瀏覽器裡，不會上傳。</p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="ac-field">
      <legend>{label}</legend>
      {children}
    </fieldset>
  );
}

/** 選項小圖：用同一套合成畫出「換成這個選項」的樣子 */
function Look({ atlas, recipe, box }: { atlas: Atlas | null; recipe: Recipe; box: Box }) {
  const key = JSON.stringify(recipe);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const src = useMemo(() => (atlas ? compose(atlas, recipe) : null), [atlas, key]);
  return <Pixel src={src} box={box} />;
}

// 玩學院 RPG 角色：部件清單、角色配方、圖層合成（瀏覽器端）。
// 圖集 public/avatar/rpg-v2.webp 由玩學院 RPG 專案已核可的圖層合成（128×128 原生格，座標在 avatarAtlas.json）。
// 合成順序與遮罩規則照 RPG 專案文件「09_E線裝備總表」第 7、8 節與「04 表情 8 種」，不要自行調整。

export type Job = "machinist" | "artificer" | "colorist";
export type Slot = "weapon" | "head" | "face" | "hair" | "back" | "shoes";

/** 角色配方：只存部件編號，之後的遊戲用同一份就能畫出同一個角色 */
export type Recipe = {
  v: 1;
  job: Job;
  skin: string;
  hair: string;
  hairColor: string;
  eyes: string;
  eyeColor: string;
  brow: string;
  mood: string;
  equip: Partial<Record<Slot, string>>;
  /** 是否舉起武器（戰鬥姿勢） */
  battle: boolean;
};

export type Rect = [sx: number, sy: number, w: number, h: number, dx: number, dy: number];
export type Atlas = { img: HTMLImageElement; map: Record<string, Rect> };

export const SKINS = [
  { id: "01", color: "#ffe0c4" },
  { id: "02", color: "#facdaa" },
  { id: "03", color: "#e8b487" },
  { id: "04", color: "#c89164" },
  { id: "05", color: "#966446" },
  { id: "06", color: "#694632" },
];
export const HAIRS = [
  { id: "01", label: "俐落短髮" },
  { id: "02", label: "俏皮刺蝟頭" },
  { id: "03", label: "側分中短髮" },
  { id: "04", label: "蓬鬆捲髮" },
  { id: "05", label: "呆萌蘑菇頭" },
  { id: "06", label: "帥氣後梳頭" },
  { id: "07", label: "柔順長髮" },
  { id: "08", label: "雙馬尾" },
  { id: "09", label: "可愛鮑伯頭" },
  { id: "10", label: "高馬尾" },
  { id: "11", label: "雙丸子頭" },
  { id: "12", label: "側編麻花辮" },
];
export const HAIR_COLORS = [
  { id: "BLACK", label: "黑", color: "#383644" },
  { id: "DARKBROWN", label: "深棕", color: "#603a26" },
  { id: "LIGHTBROWN", label: "淺棕", color: "#ba8a58" },
  { id: "GOLD", label: "金黃", color: "#f2c450" },
  { id: "SILVER", label: "銀白", color: "#ccd0dc" },
  { id: "BLUE", label: "藍", color: "#4c7cd6" },
  { id: "PINK", label: "粉紅", color: "#f092b4" },
  { id: "PURPLE", label: "紫", color: "#966ed4" },
];
export const EYES = [
  { id: "01", label: "圓潤大眼" },
  { id: "02", label: "標準橢圓" },
  { id: "03", label: "細長銳利" },
  { id: "04", label: "星光亮眼" },
];
export const EYE_COLORS = [
  { id: "DEEPBLUE", label: "深藍", color: "#1e3a96" },
  { id: "GREEN", label: "碧綠", color: "#30a078" },
  { id: "AMBER", label: "琥珀", color: "#e2921e" },
  { id: "PURPLE", label: "紫", color: "#925ad6" },
  { id: "RED", label: "紅", color: "#d83846" },
  { id: "GRAY", label: "灰", color: "#969aa6" },
];
export const BROWS = [
  { id: "01", label: "標準眉" },
  { id: "02", label: "上揚眉" },
  { id: "03", label: "平直眉" },
  { id: "04", label: "俏皮眉" },
];
type Mood = { id: string; label: string; mouth: string; eyes?: "CLOSED" | "WINK"; brow?: string; emote?: string };
export const MOODS: Mood[] = [
  { id: "normal", label: "普通", mouth: "01" },
  { id: "happy", label: "開心", mouth: "01", eyes: "CLOSED" },
  { id: "laugh", label: "大笑", mouth: "02", eyes: "CLOSED" },
  { id: "surprise", label: "驚訝", mouth: "03", emote: "SURPRISE" },
  { id: "angry", label: "生氣", mouth: "04", brow: "02", emote: "ANGRY" },
  { id: "think", label: "思考", mouth: "04", emote: "QUESTION" },
  { id: "wink", label: "眨眼", mouth: "02", eyes: "WINK", emote: "STAR" },
  { id: "sad", label: "難過", mouth: "SAD", brow: "SAD", emote: "GLOOM" },
];

type JobInfo = { name: string; next: string; role: string; major: string; majorKey: string; color: string; style: string; intro: string; look: Partial<Recipe> };
export const JOBS: Record<Job, JobInfo> = {
  machinist: {
    name: "見習機工", next: "機關騎士", role: "機關工程師", major: "LEGO 積木建構與機器人", majorKey: "lego", color: "#ea5754",
    style: "近戰", intro: "用齒輪和動力機關戰鬥，站在最前面保護夥伴。",
    look: { skin: "01", hair: "02", hairColor: "DARKBROWN", eyes: "01", eyeColor: "DEEPBLUE", brow: "02" },
  },
  artificer: {
    name: "見習工匠", next: "鍛造師", role: "造物工匠", major: "3D 列印與造物", majorKey: "3d", color: "#5098d2",
    style: "遠程", intro: "什麼都做得出來，用親手打造的道具從遠處支援。",
    look: { skin: "02", hair: "09", hairColor: "LIGHTBROWN", eyes: "02", eyeColor: "GREEN", brow: "01" },
  },
  colorist: {
    name: "見習畫士", next: "色彩術士", role: "色彩魔法師", major: "美學教育與視覺創作", majorKey: "art", color: "#5cbeaa",
    style: "魔法", intro: "揮動畫筆，把顏色變成魔法。",
    look: { skin: "05", hair: "08", hairColor: "PINK", eyes: "04", eyeColor: "RED", brow: "01" },
  },
};
export const JOB_IDS = Object.keys(JOBS) as Job[];

export const SLOTS: { id: Slot; label: string }[] = [
  { id: "weapon", label: "武器" },
  { id: "head", label: "帽子" },
  { id: "face", label: "眼鏡" },
  { id: "hair", label: "髮飾" },
  { id: "back", label: "背包" },
  { id: "shoes", label: "鞋子" },
];

/** at：第幾堂拿到（0＝報到就有）；沒有 at 的是後續內容，只有「全部試穿」看得到 */
export type Item = { id: string; slot: Slot; label: string; job?: Job; at?: number; note?: string };
export const LESSONS = 12; // 一期 12 堂主修課
export const ITEMS: Item[] = [
  { id: "LEGO_BEAM", slot: "weapon", label: "樂高橫梁", job: "machinist", at: 0 },
  { id: "GEAR_HAMMER", slot: "weapon", label: "齒輪動力錘", job: "machinist", at: 8 },
  { id: "FILAMENT_SPOOL", slot: "weapon", label: "3D 列印線材捲", job: "artificer", at: 0 },
  { id: "TEST_BOAT", slot: "weapon", label: "3D 列印小船", job: "artificer", at: 8 },
  { id: "MAGIC_BRUSH", slot: "weapon", label: "魔法畫筆法杖", job: "colorist", at: 0 },
  { id: "PENCIL_WAND", slot: "weapon", label: "色鉛筆魔杖", job: "colorist", at: 8 },
  { id: "HARD_HAT", slot: "head", label: "工程安全帽", job: "machinist", at: 4 },
  { id: "BERET", slot: "head", label: "畫家貝雷帽", job: "colorist", at: 4 },
  { id: "BASEBALL_CAP", slot: "head", label: "反戴棒球帽", note: "第 2 期" },
  { id: "ROUND_GLASSES", slot: "face", label: "圓框眼鏡", at: 0 },
  { id: "SQUARE_GLASSES", slot: "face", label: "方框眼鏡", at: 0 },
  { id: "SAFETY_GOGGLES", slot: "face", label: "工坊護目鏡", job: "artificer", at: 4 },
  { id: "GEAR_CLIP", slot: "hair", label: "齒輪髮夾", at: 1 },
  { id: "RIBBON", slot: "hair", label: "蝴蝶結", at: 2 },
  { id: "SCHOOL_BAG", slot: "back", label: "玩學院小書包", at: 0 },
  { id: "TOTE_PACK", slot: "back", label: "托特背包", note: "活動紀念" },
  { id: "DRAWSTRING_PACK", slot: "back", label: "束口包", note: "活動紀念" },
  { id: "SNEAKERS", slot: "shoes", label: "運動鞋", at: 6 },
  { id: "RAIN_BOOTS", slot: "shoes", label: "水滴雨靴", note: "第 2 期" },
];

/** 武器只能給自己的職業（戰鬥姿勢的手臂和袖子依職業製作）；其他配件「全部試穿」時不分職業 */
export function unlocked(it: Item, job: Job, lesson: number, tryAll: boolean) {
  if (it.slot === "weapon" && it.job !== job) return false;
  if (tryAll) return true;
  return it.at !== undefined && it.at <= lesson && (!it.job || it.job === job);
}

export const DEFAULT_RECIPE: Recipe = {
  v: 1,
  job: "machinist",
  skin: "02",
  hair: "02",
  hairColor: "DARKBROWN",
  eyes: "01",
  eyeColor: "DEEPBLUE",
  brow: "01",
  mood: "normal",
  equip: { weapon: "LEGO_BEAM", back: "SCHOOL_BAG" },
  battle: true,
};

const okId = (list: { id: string }[], v: unknown, fallback: string) => (list.some((x) => x.id === v) ? (v as string) : fallback);

/** 把任何來源的配方（瀏覽器存檔、換職業、退回前一堂）整理成一定畫得出來的配方 */
export function cleanRecipe(raw: Partial<Recipe> | null | undefined, lesson: number, tryAll: boolean): Recipe {
  const r = raw ?? {};
  const d = DEFAULT_RECIPE;
  const job = JOB_IDS.includes(r.job as Job) ? (r.job as Job) : d.job;
  const equip: Recipe["equip"] = {};
  for (const { id: slot } of SLOTS) {
    const it = ITEMS.find((x) => x.slot === slot && x.id === r.equip?.[slot]);
    if (it && unlocked(it, job, lesson, tryAll)) equip[slot] = it.id;
  }
  if (!equip.weapon) equip.weapon = ITEMS.find((x) => x.slot === "weapon" && x.job === job && x.at === 0)!.id;
  return {
    v: 1,
    job,
    skin: okId(SKINS, r.skin, d.skin),
    hair: okId(HAIRS, r.hair, d.hair),
    hairColor: okId(HAIR_COLORS, r.hairColor, d.hairColor),
    eyes: okId(EYES, r.eyes, d.eyes),
    eyeColor: okId(EYE_COLORS, r.eyeColor, d.eyeColor),
    brow: okId(BROWS, r.brow, d.brow),
    mood: okId(MOODS, r.mood, d.mood),
    equip,
    battle: r.battle !== false,
  };
}

/* ---------- 瀏覽器存檔 ---------- */

const STORE = "pc_avatar_v2";
/** touched：捏過外觀（沒捏過時，換職業會換成該職業的預設外觀）；done：已完成創角 */
export type Save = { recipe: Recipe; name: string; lesson: number; tryAll: boolean; touched: boolean; done: boolean; mute: boolean };

export function readSave(): Save {
  let s: Partial<Save> = {};
  try {
    s = JSON.parse(localStorage.getItem(STORE) ?? "null") ?? {};
  } catch {
    // 存檔壞掉或瀏覽器不給存：從頭開始
  }
  const lesson = Math.min(LESSONS, Math.max(0, Math.floor(Number(s.lesson)) || 0));
  const first = { ...DEFAULT_RECIPE, ...JOBS[DEFAULT_RECIPE.job].look };
  return {
    recipe: cleanRecipe(s.recipe ?? first, lesson, !!s.tryAll),
    name: typeof s.name === "string" ? s.name.slice(0, 8) : "",
    lesson,
    tryAll: !!s.tryAll,
    touched: !!s.touched,
    done: !!s.done,
    mute: !!s.mute,
  };
}
export function writeSave(s: Save) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    // 無痕模式等情況存不了，不影響遊玩
  }
}

/* ---------- 合成 ---------- */

const N = 128; // 原生畫布
const HAT_NO_MASK = ["08", "10"]; // 雙馬尾、高馬尾戴帽時不隱藏頭髮
const OUTLINE = "rgb(42,24,28)";

let atlasPromise: Promise<Atlas> | null = null;
export function loadAtlas(): Promise<Atlas> {
  atlasPromise ??= Promise.all([
    import("./avatarAtlas.json"),
    new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("角色圖集載入失敗"));
      im.src = "/avatar/rpg-v2.webp";
    }),
  ])
    .then(([m, img]) => ({ img, map: m.default as unknown as Record<string, Rect> }))
    .catch((e) => {
      atlasPromise = null; // 下次可以重試
      throw e;
    });
  return atlasPromise;
}

function layer() {
  const c = document.createElement("canvas");
  c.width = N;
  c.height = N;
  return c.getContext("2d", { willReadFrequently: true })!;
}

/** 依配方畫出 128×128 的角色；blink＝待機動態的眨眼影格 */
export function compose({ img, map }: Atlas, r: Recipe, blink = false): HTMLCanvasElement {
  const out = layer();
  const draw = (ctx: CanvasRenderingContext2D, key: string) => {
    const s = map[key];
    if (s) ctx.drawImage(img, s[0], s[1], s[2], s[3], s[4], s[5], s[2], s[3]);
  };
  // 部件先套遮罩（擦掉遮罩白色範圍）再回傳
  const masked = (key: string, ...masks: (string | false)[]) => {
    const l = layer();
    draw(l, key);
    l.globalCompositeOperation = "destination-out";
    for (const m of masks) if (m) draw(l, m);
    return l.canvas;
  };
  const pick = (key: string, variant: string) => (map[`${key}:${variant}`] ? `${key}:${variant}` : key);

  const { equip: e, job } = r;
  const battle = r.battle && !!e.weapon;
  const mood = MOODS.find((m) => m.id === r.mood) ?? MOODS[0];
  const dark = Number(r.skin) >= 4 ? "d" : ""; // 膚色 04～06 用深色版嘴型
  const armMask = battle && pick("mask:arm", job);
  const hatMask = !!e.head && !HAT_NO_MASK.includes(r.hair) && pick(`mask:${e.head}`, r.hair);
  const shoeMask = !!e.shoes && `mask:${e.shoes}`;

  if (e.back) draw(out, `backB:${e.back}`);
  const hairBack = masked(`hb:${r.hair}:${r.hairColor}`, hatMask);
  out.drawImage(hairBack, 0, 0);
  out.drawImage(masked(`body:${r.skin}`, armMask), 0, 0);
  out.drawImage(masked(`outfit:${job}`, armMask, shoeMask), 0, 0);
  if (e.shoes) draw(out, `shoes:${e.shoes}`);
  if (e.back) draw(out, `backF:${e.back}`);

  draw(out, `mouth:${mood.mouth}${dark}`);
  if (mood.eyes === "CLOSED" || blink) draw(out, "eyes:CLOSED");
  else if (mood.eyes === "WINK") {
    out.save();
    out.beginPath();
    out.rect(0, 0, 60, N);
    out.clip();
    draw(out, `eyes:${r.eyes}:${r.eyeColor}`);
    out.restore();
    draw(out, "eyes:WINK_R");
  } else draw(out, `eyes:${r.eyes}:${r.eyeColor}`);
  draw(out, `brow:${mood.brow ?? r.brow}:${r.hairColor}`);

  const goggles = e.face === "SAFETY_GOGGLES"; // 護目鏡戴在前髮外面，一般眼鏡在前髮裡面
  if (e.face && !goggles) draw(out, `face:${e.face}`);
  const hairFront = masked(`hf:${r.hair}:${r.hairColor}`, hatMask);
  out.drawImage(hairFront, 0, 0);
  if (goggles) draw(out, "face:SAFETY_GOGGLES");
  if (e.hair) draw(out, `hair:${e.hair}`);
  if (e.head) draw(out, `head:${e.head}`);

  if (battle) {
    const arm = layer();
    draw(arm, `arm:${job}:${r.skin}`);
    // 雨靴的遮罩也要套在袖子層（袖子層含褲腳補片）
    arm.drawImage(masked(`sleeve:${job}`, e.shoes === "RAIN_BOOTS" && shoeMask), 0, 0);
    // 手臂壓到頭髮的地方描一格外框，才不會黏在一起
    const hair = layer();
    hair.drawImage(hairBack, 0, 0);
    hair.drawImage(hairFront, 0, 0);
    const a = arm.getImageData(0, 0, N, N).data;
    const h = hair.getImageData(0, 0, N, N).data;
    const on = (x: number, y: number) => a[(y * N + x) * 4 + 3] > 0;
    out.fillStyle = OUTLINE;
    for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++)
        if (!on(x, y) && h[(y * N + x) * 4 + 3] > 0 && (on(x + 1, y) || on(x - 1, y) || on(x, y + 1) || on(x, y - 1))) out.fillRect(x, y, 1, 1);
    out.drawImage(arm.canvas, 0, 0);
    draw(out, `weapon:${e.weapon}`);
  }
  if (mood.emote) draw(out, `emote:${mood.emote}`);
  return out.canvas;
}

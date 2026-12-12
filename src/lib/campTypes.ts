// 冬夏令營頁面：型別、預設內容與小工具（瀏覽器與伺服器都能用，不可引用 supabase）
// 資料表見 supabase/migrations/0022_camps.sql
// 2026-11-15 使用者決定：以梯次報名、一律全天；營隊頁不顯示價格；選單依日期自動出現、也可手動；有早鳥優惠

import type { CSSProperties } from "react";

export const CAMP_TAG = "camps"; // 官網快取標籤（頂端選單）

export type SeasonKind = "winter" | "summer";
export type MenuMode = "auto" | "on" | "off";
export type CampMajor = "lego" | "3d" | "art" | "mix";

export type FlowStep = { time: string; title: string; note?: string };
export type FaqItem = { cat: string; q: string; a: string };
// 營隊封面的顯示位置（2026-11-30）：原圖保留，框固定 4:5。
// 做法：object-fit: cover＋object-position x% y%，再以同一點為中心放大 z 倍。
// 原圖上 x%、y% 的那一點會固定在框的 x%、y%，所以後台預覽和官網顯示一模一樣。
export type CoverCrop = { x: number; y: number; z: number };
export const COVER_ZOOM_MAX = 3;
export function normCrop(c: unknown): CoverCrop | null {
  if (!c || typeof c !== "object") return null;
  const o = c as Record<string, unknown>;
  const clamp = (v: unknown, lo: number, hi: number, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return { x: clamp(o.x, 0, 1, 0.5), y: clamp(o.y, 0, 1, 0.5), z: clamp(o.z, 1, COVER_ZOOM_MAX, 1) };
}
export function cropStyle(c: CoverCrop | null | undefined): CSSProperties | undefined {
  if (!c) return undefined;
  const pos = `${(c.x * 100).toFixed(2)}% ${(c.y * 100).toFixed(2)}%`;
  return { objectFit: "cover", objectPosition: pos, transformOrigin: pos, transform: c.z > 1 ? `scale(${c.z.toFixed(3)})` : undefined };
}

export type CampPhoto = { url: string; path?: string | null; width: number; height: number };

export type CampSeason = {
  id: string;
  season: SeasonKind;
  year: number;
  slug: string;
  title: string;
  headline: string;
  intro: string;
  cover_url: string | null;
  cover_path: string | null;
  cover_crop: CoverCrop | null; // 首屏照片在 4:5 框裡的位置
  status: "draft" | "published";
  menu_mode: MenuMode;
  promo_from: string | null;
  early_until: string | null;
  early_text: string | null;
  multi_discounts: number[] | null; // 一次報名多梯次：[第二梯, 第三梯起] 每人折抵（空＝沒有；2026-12-12，migration 0035）
  day_flow: FlowStep[];
  faq: FaqItem[];
  bring: string;
  pickup: string;
  photos: CampPhoto[];
  poster: CampPhoto | null; // 總海報（2160×2700 直式，等比例縮小顯示）
  updated_at?: string;
};

export type CampProgram = {
  id: string;
  season_id: string;
  plan_id: string | null;
  run_id: string | null;
  title: string;
  tagline: string;
  major: CampMajor;
  stages: string[];
  grade_text: string | null;
  highlights: string[];
  takeaway: string | null;
  show_schedule: boolean;
  day_overrides: Record<string, string>;
  cover_url: string | null;
  cover_path: string | null;
  poster: CampPhoto | null; // 梯次海報
  cover_crop: CoverCrop | null; // 封面在 4:5 框裡的位置
  hover_video: string | null; // 滑鼠預覽影片（YouTube 網址，0033）
  sort: number;
  published: boolean;
};

// 官網用：一個營隊整理好要顯示的內容（不含價格）
export type SeatState = "soon" | "open" | "few" | "full" | "waitlist" | "closed";
export type CampDay = { day: string; am: string; pm: string };
export type CampCard = {
  id: string;
  title: string;
  tagline: string;
  major: CampMajor;
  stages: string[];
  grade_text: string | null;
  highlights: string[];
  takeaway: string | null;
  cover_url: string | null;
  cover_crop: CoverCrop | null;
  poster: CampPhoto | null;
  video_id: string | null; // 滑鼠移到卡片上播的 YouTube 影片代碼
  color: Brand;
  days: string[]; // 上課日 YYYY-MM-DD
  schedule: CampDay[]; // 每天上午／下午（show_schedule 關掉就是空的）
  time_text: string; // 例：每天 9:30–16:00
  venue: string | null;
  seat: SeatState;
  left: number | null;
  signup_href: string | null; // 報名頁；還沒開放就是 null
  notify_href: string; // 「開放時通知我」
  deadline: string | null;
};

export type Brand = "yellow" | "green" | "red" | "blue";
export const BRAND_CYCLE: Brand[] = ["blue", "red", "green", "yellow"];

export const SEASON_LABEL: Record<SeasonKind, string> = { winter: "冬令營", summer: "夏令營" };
export const SEASON_ICON: Record<SeasonKind, string> = { winter: "❄️", summer: "☀️" };

export const MAJOR_INFO: Record<CampMajor, { label: string; short: string; color: Brand }> = {
  lego: { label: "LEGO 積木建構與機器人", short: "LEGO", color: "red" },
  "3d": { label: "3D 列印與造物", short: "3D 造物", color: "blue" },
  art: { label: "美學教育與視覺創作", short: "美術", color: "green" },
  mix: { label: "跨域主題", short: "跨域", color: "yellow" },
};

// 五階段（與 content.ts 的 levels 一致，不可自行更改）
export const CAMP_STAGES = [
  { slug: "wanbao", name: "玩寶", grades: "幼幼～大班", min: -3, max: 0 },
  { slug: "wantong", name: "玩童", grades: "小一～小二", min: 1, max: 2 },
  { slug: "wanle", name: "玩樂", grades: "小三～小五", min: 3, max: 5 },
  { slug: "wanchuang", name: "玩創", grades: "小六～國二", min: 6, max: 8 },
  { slug: "wanjia", name: "玩家", grades: "國三以上", min: 9, max: 12 },
] as const;

// 營隊勾選的階段 → 報名表的年級範圍（年級：-3 幼幼…0 大班、1–6 小一～小六、7–9 國中、10–12 高中）
// 沒勾階段＝不限；最低是幼幼或最高是高三時存空白（不限）
export function stageGradeRange(stages: readonly string[]): { grade_min: number | null; grade_max: number | null } {
  const picked = CAMP_STAGES.filter((c) => stages.includes(c.slug));
  if (!picked.length) return { grade_min: null, grade_max: null };
  const min = Math.min(...picked.map((c) => c.min));
  const max = Math.max(...picked.map((c) => c.max));
  return { grade_min: min <= -3 ? null : min, grade_max: max >= 12 ? null : max };
}
export const STAGE_NAME: Record<string, string> = Object.fromEntries(CAMP_STAGES.map((s) => [s.slug, s.name]));

export const MENU_MODE_LABEL: Record<MenuMode, string> = {
  auto: "依日期自動（從「開始宣傳」那天出現，最後一梯結束後自動收起）",
  on: "一直顯示",
  off: "不顯示",
};

// 預設一天的流程（營隊時段與課程規劃的 CAMP_SLOTS 一致：上午 9:30–12:00、下午 13:30–16:00）
export const DEFAULT_DAY_FLOW: FlowStep[] = [
  { time: "09:15", title: "報到", note: "老師在門口迎接，放好書包、換室內鞋" },
  { time: "09:30", title: "上午課程", note: "今天的任務說明、動手做" },
  { time: "12:00", title: "午餐與休息", note: "老師陪同用餐、午休" },
  { time: "13:30", title: "下午課程", note: "延續上午的作品，測試、改良" },
  { time: "15:40", title: "作品分享", note: "上台介紹今天的成果、整理教室" },
  { time: "16:00", title: "接回家", note: "家長到教室接孩子" },
];

// 預設 Q&A：含【待填】的題目在官網不會出現，老師填好才顯示
export const DEFAULT_FAQ: FaqItem[] = [
  { cat: "報名", q: "想報好幾梯，要分開報名嗎？可以只報上午或下午嗎？", a: "不用分開填。在任一梯的報名表勾選「也想參加其他梯次」，就能用同一份資料一起報名，匯款也可以合併一筆。營隊一律全天參加，不分上午、下午報名。" },
  { cat: "報名", q: "報名後怎麼付款？", a: "線上填好報名表後，會拿到報名編號和查詢連結。依頁面上的資訊匯款並回填帳號末五碼，我們確認後會私訊通知您報名完成。" },
  { cat: "報名", q: "額滿了還可以報名嗎？", a: "可以登記候補，有名額時會依登記順序通知您。" },
  { cat: "報名", q: "沒有達到開課人數怎麼辦？", a: "我們會在開課前通知您，並說明退費方式。" },
  { cat: "報名", q: "臨時不能參加可以退費嗎？", a: "依報名頁上的退費辦法辦理。" },
  { cat: "課程", q: "孩子沒有學過，可以參加嗎？", a: "可以。每個營隊都依孩子的年齡階段設計，從基礎開始，老師會依每個孩子的程度調整。" },
  { cat: "課程", q: "作品可以帶回家嗎？", a: "可以，每個營隊介紹裡都有寫會帶回家的作品。" },
  { cat: "生活", q: "中午怎麼吃？", a: "【待填】自備便當或統一訂餐、能不能加熱。" },
  { cat: "生活", q: "孩子有過敏或需要特別照顧的地方？", a: "報名表可以填寫照護注意事項，老師上課前都會先看過。" },
];
export const DEFAULT_BRING = "水壺\n室內鞋\n薄外套\n個人藥品（需要時）";
export const DEFAULT_PICKUP = "【待填】上下課地點、停車與接送方式。";

/** 營隊報名頁首屏的師資與人數說明（2026-12-03 使用者指定文字；12-05 營隊主頁拿掉，只留報名頁） */
export const CAMP_PROMISE = "小班 12 人・玩學院超專業師資全程陪伴";

export const isPending =(s: string | null | undefined) => !!s && s.includes("【待填】");

// ---------- 日期（台灣時間） ----------
const TZ = "Asia/Taipei";
const ymdFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
export const todayTw = (d: Date = new Date()) => ymdFmt.format(d);
export const isoToYmd = (iso: string) => ymdFmt.format(new Date(iso));
const WD = ["日", "一", "二", "三", "四", "五", "六"];
export function fmtMd(ymd: string): string {
  const d = new Date(ymd + "T00:00:00Z");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${WD[d.getUTCDay()]}）`;
}
export function fmtDays(days: string[]): string {
  if (days.length === 0) return "日期未定";
  if (days.length === 1) return fmtMd(days[0]);
  return `${fmtMd(days[0])} ～ ${fmtMd(days[days.length - 1])}`;
}
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86400000);
}

// 頂端選單要不要出現冬夏令營入口
export function menuVisible(s: Pick<CampSeason, "status" | "menu_mode" | "promo_from">, lastDay: string | null, today = todayTw()): boolean {
  if (s.status !== "published" || s.menu_mode === "off") return false;
  if (s.menu_mode === "on") return true;
  if (!s.promo_from || today < s.promo_from) return false;
  return !lastDay || today <= lastDay;
}

// 早鳥：還剩幾天（含截止當天；已過期為 null）
// 一次報名多梯次的第 n 個「加報」梯次（0 起算＝第二梯）每人折多少；超過設定的梯數用最後一個
export function multiDiscountAt(list: number[] | null | undefined, n: number): number {
  const l = (list ?? []).map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  if (l.length === 0) return 0;
  return l[Math.min(n, l.length - 1)];
}

export function earlyDaysLeft(s: Pick<CampSeason, "early_until">, today = todayTw()): number | null {
  if (!s.early_until || today > s.early_until) return null;
  return daysBetween(today, s.early_until);
}

export const SEAT_TEXT: Record<SeatState, string> = {
  soon: "即將開放報名",
  open: "報名中",
  few: "即將額滿",
  full: "額滿",
  waitlist: "額滿・可候補",
  closed: "報名已截止",
};

// ---------- 營隊價格（2026-11-29 使用者決定：只有「正常價格」和「早鳥優惠」兩種，報名時依日期自動帶入）----------
// 存在活動報名開課的 prices：正常價格 key "p1"、早鳥 key "early"；早鳥截止日是這一季的 early_until（含當天）
export const PRICE_KEY_REGULAR = "p1";
export const PRICE_KEY_EARLY = "early";
type PriceLike = { key: string; label: string; amount: number; seats: number };
export function earlyActive(earlyUntil: string | null | undefined, today = todayTw()): boolean {
  return !!earlyUntil && today <= earlyUntil;
}
// 現在可以報名的方案：早鳥期間只有早鳥價；過了只有正常價格。沒有設早鳥價的開課照原樣
export function activePrices<T extends PriceLike>(prices: T[], earlyUntil: string | null | undefined, today = todayTw()): T[] {
  if (!prices.some((p) => p.key === PRICE_KEY_EARLY)) return prices;
  const early = earlyActive(earlyUntil, today);
  const list = prices.filter((p) => (p.key === PRICE_KEY_EARLY) === early);
  return list.length ? list : prices.filter((p) => p.key !== PRICE_KEY_EARLY);
}

// 從 YouTube 網址取出影片代碼（watch?v=、youtu.be/、shorts/、embed/ 都可以）；不是 YouTube 就回 null
export function youtubeId(url: string | null | undefined): string | null {
  const u = (url ?? "").trim();
  if (!u) return null;
  const m =
    /^https?:\/\/(?:www\.|m\.)?youtube\.com\/(?:shorts\/|embed\/|live\/|watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})/.exec(u) ??
    /^https?:\/\/youtu\.be\/([A-Za-z0-9_-]{11})/.exec(u);
  return m ? m[1] : null;
}

// 頂部公告列與右下角最新消息小卡的型別與常數（瀏覽器與伺服器都能引用，不可引用 supabase）

// 公告列：auto＝自動顯示最近一場報名中的活動；camp＝宣傳整季冬夏令營；custom＝後台自己寫；off＝不顯示
export type NoticeMode = "auto" | "camp" | "custom" | "off";
export type NoticeSetting = { mode: NoticeMode; text: string; cta: string; href: string };
// 最新消息小卡：runId 空白＝自動挑最近一場；NEWS_CAMP＝宣傳整季冬夏令營（連到 /camp）
export type NewsSetting = { on: boolean; runId: string | null };
export const NEWS_CAMP = "camp";

// 一場報名中的活動（給公告列與小卡用）
export type OpenRunSummary = {
  runId: string;
  title: string;
  date: string; // 12/20（日）
  time: string; // 09:00–12:00
  area: string; // 台中場
  image: string | null;
  href: string;
  tag?: string; // 小卡左上角標籤，預設「報名中」
  cta?: string; // 小卡按鈕文字，預設「立即報名」
};

// 正在報名的冬夏令營（整季，給公告列與小卡宣傳用；2026-12-18）
export type CampPromo = {
  slug: string;
  title: string; // 2027 冬令營
  count: number; // 報名中的梯次數
  early: string | null; // 早鳥截止 12/25（已過期為 null）
  firstDate: string; // 第一梯日期 1/21（四）
  image: string | null;
};

export type NoticeBar = { text: string; cta: string; href: string };

export const NOTICE_TEXT_MAX = 40;
export const NOTICE_CTA_MAX = 8;
export const NOTICE_HREF_MAX = 200;

export const DEFAULT_NOTICE: NoticeSetting = { mode: "auto", text: "", cta: "看活動", href: "/workshops" };
export const DEFAULT_NEWS: NewsSetting = { on: true, runId: null };

// 連結只接受本站路徑或 https 網址
export const validHref = (h: string) => /^\/(?!\/)[^\s]*$/.test(h) || /^https:\/\/[^\s]+$/.test(h);

// 自動模式的公告文字：手機只顯示一行，重點放前面
export const autoNoticeText = (r: OpenRunSummary) => `報名中｜${r.title} ${r.date}${r.area ? ` ${r.area}` : ""}`;

// 冬夏令營模式的公告文字：手機只顯示一行，重點放前面
export const campNoticeText = (c: CampPromo) =>
  `${c.title}報名中｜${c.count > 1 ? `${c.count} 梯任選，` : ""}${c.early ? `早鳥 ${c.early} 前` : `${c.firstDate.replace(/（.）$/, "")} 開始`}`;

export const campNoticeCta = (c: CampPromo) => (c.title.includes("夏") ? "看夏令營" : "看冬令營");

// 冬夏令營宣傳小卡（關掉後記在瀏覽器，換季才會再出現）
export const campNewsItem = (c: CampPromo): OpenRunSummary => ({
  runId: `camp:${c.slug}`,
  title: c.count > 1 ? `${c.title}｜${c.count} 梯主題任選` : c.title,
  date: c.early ? `早鳥 ${c.early} 前` : `${c.firstDate} 開始`,
  time: "",
  area: "",
  image: c.image,
  href: "/camp",
  tag: "報名中",
  cta: "看營隊介紹",
});

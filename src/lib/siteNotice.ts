// 頂部公告列與右下角最新消息小卡：讀後台設定（site_settings 的 notice、news）與報名中的活動。只能在伺服器使用。
// 官網每一頁都會用到，所以讀取結果都有快取：設定跟著「官網區塊開關」的 tag；報名中的活動 5 分鐘更新一次，後台改開課時也會立即更新
import { authHeaders, supabaseConfig } from "./supabase";
import { SITE_FLAGS_TAG } from "./siteFlags";
import { announcement } from "./content";
import { fmtTimes, runTitle, type Run, type Slot, type Theme } from "./eventTypes";
import { CAMP_TAG, fmtMd, todayTw } from "./campTypes";
import {
  DEFAULT_NEWS,
  DEFAULT_NOTICE,
  NEWS_CAMP,
  autoNoticeText,
  campNewsItem,
  campNoticeCta,
  campNoticeText,
  type CampPromo,
  type NewsSetting,
  type NoticeBar,
  type NoticeSetting,
  type OpenRunSummary,
} from "./noticeTypes";

export * from "./noticeTypes";
export const OPEN_RUNS_TAG = "open-runs";

async function cachedGet<T>(path: string, tags: string[], revalidate: number): Promise<T | null> {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, { headers: authHeaders(cfg.key), next: { tags, revalidate } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function getNoticeSettings(): Promise<{ notice: NoticeSetting; news: NewsSetting }> {
  const rows = await cachedGet<{ key: string; value: Record<string, unknown> }[]>(
    "site_settings?key=in.(notice,news)&select=key,value",
    [SITE_FLAGS_TAG],
    3600,
  );
  const m = new Map((rows ?? []).map((r) => [r.key, r.value]));
  return {
    notice: { ...DEFAULT_NOTICE, ...((m.get("notice") as Partial<NoticeSetting>) ?? {}) },
    news: { ...DEFAULT_NEWS, ...((m.get("news") as Partial<NewsSetting>) ?? {}) },
  };
}

// 報名中的活動，依最近一場場次排序（已經過的場次不算）
export async function getOpenRunSummaries(): Promise<OpenRunSummary[]> {
  const tags = [OPEN_RUNS_TAG];
  const runs = await cachedGet<Pick<Run, "id" | "theme_id" | "title" | "cover_url">[]>(
    "activity_runs?status=eq.open&select=id,theme_id,title,cover_url",
    tags,
    300,
  );
  if (!runs?.length) return [];
  const ids = runs.map((r) => r.id).join(",");
  const themeIds = [...new Set(runs.map((r) => r.theme_id))].join(",");
  const [themes, slots] = await Promise.all([
    cachedGet<Pick<Theme, "id" | "title" | "cover_url" | "activity_id">[]>(`activity_themes?id=in.(${themeIds})&select=id,title,cover_url,activity_id`, tags, 300),
    cachedGet<Pick<Slot, "run_id" | "label" | "area" | "times" | "first_start" | "state">[]>(
      `activity_slots?run_id=in.(${ids})&state=neq.cancelled&select=run_id,label,area,times,first_start,state&order=first_start`,
      tags,
      300,
    ),
  ]);
  // 冬夏令營的開課直接連到營隊報名頁
  const campRows = await cachedGet<{ id: string; run_id: string }[]>(
    `camp_programs?run_id=in.(${ids})&published=eq.true&select=id,run_id`,
    tags,
    300,
  );
  const campOf = new Map((campRows ?? []).map((c) => [c.run_id, c.id]));
  const actIds = [...new Set((themes ?? []).map((t) => t.activity_id).filter(Boolean))];
  const acts = actIds.length
    ? await cachedGet<{ id: string; image_url: string | null }[]>(`activities?id=in.(${actIds.join(",")})&select=id,image_url`, tags, 300)
    : [];
  const tm = new Map((themes ?? []).map((t) => [t.id, t]));
  const am = new Map((acts ?? []).map((a) => [a.id, a.image_url]));
  const now = new Date().toISOString();
  const out: (OpenRunSummary & { sortKey: string })[] = [];
  for (const run of runs) {
    const theme = tm.get(run.theme_id);
    if (!theme) continue;
    const slot = (slots ?? []).find((s) => s.run_id === run.id && (s.first_start ?? "9") >= now) ?? (slots ?? []).find((s) => s.run_id === run.id);
    const when = slot ? fmtTimes(slot.times) : "";
    const [date = "", ...rest] = when.split(" ");
    out.push({
      runId: run.id,
      title: runTitle(run, theme),
      date,
      time: rest.join(" "),
      area: slot?.label?.trim() || slot?.area?.trim() || "",
      image: run.cover_url || theme.cover_url || (theme.activity_id ? am.get(theme.activity_id) ?? null : null),
      href: campOf.has(run.id) ? `/camp/signup/${campOf.get(run.id)}` : `/signup/${run.id}`,
      sortKey: slot?.first_start ?? "9",
    });
  }
  return out.sort((a, b) => a.sortKey.localeCompare(b.sortKey)).map(({ sortKey: _, ...r }) => r);
}

// 正在報名的冬夏令營（整季）：從報名中的營隊梯次找出最近開始的那一季；沒有就回 null
export async function getCampPromo(runs?: OpenRunSummary[]): Promise<CampPromo | null> {
  const list = (runs ?? (await getOpenRunSummaries())).filter((r) => r.href.startsWith("/camp/signup/"));
  if (list.length === 0) return null;
  type Row = {
    run_id: string;
    camp_seasons: { slug: string; title: string; status: string; early_until: string | null; cover_url: string | null; poster: { url: string } | null } | null;
  };
  const rows = await cachedGet<Row[]>(
    `camp_programs?run_id=in.(${list.map((r) => r.runId).join(",")})&published=eq.true&select=run_id,camp_seasons(slug,title,status,early_until,cover_url,poster)`,
    [OPEN_RUNS_TAG, CAMP_TAG],
    300,
  );
  const seasonOf = new Map((rows ?? []).filter((r) => r.camp_seasons?.status === "published").map((r) => [r.run_id, r.camp_seasons!]));
  // list 已依日期排序：第一個找得到季別的梯次就是最近的一季
  const first = list.find((r) => seasonOf.has(r.runId));
  if (!first) return null;
  const season = seasonOf.get(first.runId)!;
  const same = list.filter((r) => seasonOf.get(r.runId)?.slug === season.slug);
  const today = todayTw();
  const early = season.early_until && today <= season.early_until ? fmtMd(season.early_until).replace(/（.）$/, "") : null;
  return {
    slug: season.slug,
    title: season.title,
    count: same.length,
    early,
    firstDate: first.date,
    image: season.cover_url || season.poster?.url || first.image,
  };
}

// 官網外框用：頂部公告列要顯示什麼、右下角小卡放哪一場
export async function getSiteNotice(): Promise<{ bar: NoticeBar | null; news: OpenRunSummary | null }> {
  const [{ notice: n0 }, runs] = await Promise.all([getNoticeSettings(), getOpenRunSummaries()]);
  // 預覽用：強制冬夏令營模式（不合併）
  const notice = { ...n0, mode: "camp" as const };
  const news = { on: true, runId: NEWS_CAMP };
  const wantCamp = notice.mode === "camp" || (news.on && news.runId === NEWS_CAMP);
  const camp = wantCamp ? await getCampPromo(runs) : null;
  const autoBar = (): NoticeBar | null =>
    runs[0]
      ? { text: autoNoticeText(runs[0]), cta: "立即報名", href: runs[0].href }
      : announcement.text
        ? { text: announcement.text, cta: announcement.cta, href: announcement.href }
        : null;
  let bar: NoticeBar | null = null;
  if (notice.mode === "custom" && notice.text.trim()) {
    bar = { text: notice.text.trim(), cta: notice.cta.trim() || "看更多", href: notice.href || "/workshops" };
  } else if (notice.mode === "camp") {
    // 營隊都不在報名中時，自動退回「自動」模式
    bar = camp ? { text: campNoticeText(camp), cta: campNoticeCta(camp), href: "/camp" } : autoBar();
  } else if (notice.mode === "auto") {
    bar = autoBar();
  }
  let card: OpenRunSummary | null = null;
  if (news.on) {
    if (news.runId === NEWS_CAMP) card = camp ? campNewsItem(camp) : runs[0] ?? null;
    else card = (news.runId ? runs.find((r) => r.runId === news.runId) : undefined) ?? runs[0] ?? null;
  }
  return { bar, news: card };
}

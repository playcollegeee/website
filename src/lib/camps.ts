// 冬夏令營頁面：伺服器端讀取資料（官網與後台共用）。只能在伺服器使用。
import { authHeaders, isUuid, sbGet, supabaseConfig } from "./supabase";
import { slotsWithUsage, type SlotWithUsage } from "./events";
import type { Run } from "./eventTypes";
import { campDays, CAMP_SLOTS } from "./plans";
import {
  BRAND_CYCLE,
  CAMP_TAG,
  PRICE_KEY_EARLY,
  SEASON_ICON,
  activePrices,
  SEASON_LABEL,
  isoToYmd,
  menuVisible,
  normCrop,
  todayTw,
  youtubeId,
  type CampCard,
  type CampDay,
  type CampProgram,
  type CampSeason,
  type SeatState,
} from "./campTypes";
export * from "./campTypes";



type PlanRow = { id: string; title: string; theme: string | null; start_date: string | null; end_date: string | null; status: string };
type ItemRow = { plan_id: string; day: string | null; slot: "am" | "pm" | null; title: string | null };

export type ProgramBundle = {
  program: CampProgram;
  plan: PlanRow | null;
  run: Run | null;
  slots: SlotWithUsage[];
  items: ItemRow[];
  days: string[];
};

// 一個營隊的上課日：有報名場次就用場次的時間，沒有就用課程規劃的日期（週一～五）
function programDays(plan: PlanRow | null, slots: SlotWithUsage[]): string[] {
  const fromSlots = [...new Set(slots.flatMap((s) => (s.times ?? []).map((t) => isoToYmd(t.start))))].sort();
  if (fromSlots.length) return fromSlots;
  return campDays(plan?.start_date ?? null, plan?.end_date ?? null).flatMap((w) => w.days);
}

export async function loadPrograms(seasonId: string, onlyPublished: boolean): Promise<ProgramBundle[]> {
  const programs = await sbGet<CampProgram[]>(
    `camp_programs?season_id=eq.${seasonId}${onlyPublished ? "&published=eq.true" : ""}&select=*&order=sort,created_at`,
  );
  if (programs.length === 0) return [];
  const planIds = programs.map((p) => p.plan_id).filter(Boolean) as string[];
  const runIds = programs.map((p) => p.run_id).filter(Boolean) as string[];
  const [plans, items, runs, slots] = await Promise.all([
    planIds.length ? sbGet<PlanRow[]>(`plans?id=in.(${planIds.join(",")})&select=id,title,theme,start_date,end_date,status`) : [],
    planIds.length
      ? sbGet<ItemRow[]>(`plan_items?plan_id=in.(${planIds.join(",")})&section=eq.camp&select=plan_id,day,slot,title&order=day,slot`)
      : [],
    runIds.length ? sbGet<Run[]>(`activity_runs?id=in.(${runIds.join(",")})&select=*`) : [],
    runIds.length ? slotsWithUsage(runIds) : [],
  ]);
  const pm = new Map(plans.map((p) => [p.id, p]));
  const rm = new Map(runs.map((r) => [r.id, r]));
  return programs.map((program) => {
    const plan = program.plan_id ? pm.get(program.plan_id) ?? null : null;
    const run = program.run_id ? rm.get(program.run_id) ?? null : null;
    const ss = run ? slots.filter((s) => s.run_id === run.id && s.state !== "cancelled") : [];
    return { program, plan, run, slots: ss, items: items.filter((i) => i.plan_id === program.plan_id), days: programDays(plan, ss) };
  });
}

// 每天上午／下午的內容：官網改寫的文字優先，空白就用課程規劃的名稱
export function buildSchedule(b: Pick<ProgramBundle, "program" | "items" | "days">): CampDay[] {
  return b.days.map((day) => {
    const pick = (slot: "am" | "pm") =>
      (b.program.day_overrides?.[`${day}:${slot}`] ?? "").trim() || (b.items.find((i) => i.day === day && i.slot === slot)?.title ?? "").trim();
    return { day, am: pick("am"), pm: pick("pm") };
  });
}

function seatOf(b: ProgramBundle, today: string): { seat: SeatState; left: number | null } {
  const { run, slots } = b;
  if (!run || run.status === "draft") return { seat: "soon", left: null };
  if (run.status !== "open" || (run.deadline && today > run.deadline)) return { seat: "closed", left: null };
  const open = slots.filter((s) => s.state !== "cancelled");
  if (open.length === 0) return { seat: "soon", left: null };
  const left = open.reduce((n, s) => n + s.left, 0);
  if (left <= 0) return { seat: open.some((s) => s.waitlist) ? "waitlist" : "full", left: 0 };
  return { seat: left <= 3 ? "few" : "open", left };
}

const fmtHm = (iso: string) =>
  new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

// 官網卡片要的資料（不含價格：2026-11-15 使用者決定營隊頁不顯示價格）
export function toCard(b: ProgramBundle, i: number, today = todayTw()): CampCard {
  const { program: p, run, slots } = b;
  const { seat, left } = seatOf(b, today);
  const t = slots[0]?.times?.[0];
  const time_text = t ? `每天 ${fmtHm(t.start)}–${fmtHm(t.end)}` : `每天 ${CAMP_SLOTS[0].time.split("–")[0]}–${CAMP_SLOTS[1].time.split("–")[1]}`;
  return {
    id: p.id,
    title: p.title,
    tagline: p.tagline,
    major: p.major,
    stages: p.stages,
    grade_text: p.grade_text,
    highlights: p.highlights,
    takeaway: p.takeaway,
    cover_url: p.cover_url,
    cover_crop: normCrop(p.cover_crop),
    poster: p.poster ?? null,
    video_id: youtubeId(p.hover_video),
    color: BRAND_CYCLE[i % BRAND_CYCLE.length],
    days: b.days,
    schedule: p.show_schedule ? buildSchedule(b).filter((d) => d.am || d.pm) : [],
    time_text,
    venue: slots[0]?.venue ?? null,
    seat,
    left,
    signup_href: run && (seat === "open" || seat === "few" || seat === "waitlist") ? campSignupHref(p.id) : null,
    notify_href: `/contact?type=workshop&activity=${encodeURIComponent(p.title)}`,
    deadline: run?.deadline ?? null,
  };
}

// 營隊的報名頁（2026-11-29 使用者決定：冬夏令營報名不和活動工作坊混在一起，用營隊頁的樣子）
export const campSignupHref = (programId: string) => `/camp/signup/${programId}`;

// 營隊報名頁要的資料：這一季、這個營隊、同一季的其他營隊（只算已發布的）
export async function getProgramSignup(programId: string) {
  if (!isUuid(programId)) return null;
  const p = (await sbGet<CampProgram[]>(`camp_programs?id=eq.${programId}&published=eq.true&select=season_id`).catch(() => []))[0];
  if (!p) return null;
  const season = (await sbGet<CampSeason[]>(`camp_seasons?id=eq.${p.season_id}&select=*`).catch(() => []))[0];
  if (!season) return null;
  const bundles = await loadPrograms(season.id, true);
  const index = bundles.findIndex((b) => b.program.id === programId);
  if (index < 0) return null;
  return { season, bundles, index, bundle: bundles[index] };
}

// 這個開課是不是冬夏令營的報名（是的話回營隊與這一季的網址代號，舊的 /signup/開課 連結會轉到營隊報名頁）
export async function getCampOfRun(runId: string): Promise<{ programId: string; slug: string; title: string; season: CampSeason["season"]; published: boolean; multiDiscounts: number[] } | null> {
  if (!isUuid(runId)) return null;
  type Row = { id: string; published: boolean; camp_seasons: { slug: string; title: string; season: CampSeason["season"]; status: string; multi_discounts?: number[] | null } | null };
  const r = (
    await sbGet<Row[]>(`camp_programs?run_id=eq.${runId}&select=id,published,camp_seasons(slug,title,season,status,multi_discounts)`).catch(() => [])
  )[0];
  if (!r?.camp_seasons) return null;
  return {
    programId: r.id,
    slug: r.camp_seasons.slug,
    title: r.camp_seasons.title,
    season: r.camp_seasons.season,
    published: r.published && r.camp_seasons.status === "published",
    multiDiscounts: r.camp_seasons.multi_discounts ?? [],
  };
}

// 營隊報名的方案檢查（/api/signup 用）：早鳥期間只能用早鳥價、過了只能用正常價格；不是營隊回 null
export async function campAllowedPriceKeys(runId: string, prices: { key: string; label: string; amount: number; seats: number }[]): Promise<Set<string> | null> {
  if (!prices.some((p) => p.key === PRICE_KEY_EARLY)) return null;
  type Row = { camp_seasons: { early_until: string | null } | null };
  const r = (await sbGet<Row[]>(`camp_programs?run_id=eq.${runId}&select=camp_seasons(early_until)`).catch(() => []))[0];
  if (!r) return null;
  return new Set(activePrices(prices, r.camp_seasons?.early_until ?? null).map((p) => p.key));
}

// 所有連到冬夏令營的開課（活動與工作坊頁、公告列要排除）
export async function campRunIds(): Promise<Set<string>> {
  const rows = await sbGet<{ run_id: string }[]>("camp_programs?run_id=not.is.null&select=run_id").catch(() => []);
  return new Set(rows.map((r) => r.run_id));
}

export const lastDayOf = (bundles: ProgramBundle[]) =>
  bundles.flatMap((b) => b.days).sort().at(-1) ?? null;

// ---------- 官網 ----------
export async function getSeasonBySlug(slug: string): Promise<CampSeason | null> {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  return (await sbGet<CampSeason[]>(`camp_seasons?slug=eq.${slug}&select=*`).catch(() => []))[0] ?? null;
}

// /camp：選單上正在宣傳的那一季；沒有的話，選還沒結束、最近的一季；都沒有就選最新一季
export async function getCurrentSeason(): Promise<CampSeason | null> {
  const seasons = await sbGet<CampSeason[]>("camp_seasons?status=eq.published&select=*&order=year.desc,season.asc").catch(() => []);
  if (seasons.length === 0) return null;
  const today = todayTw();
  const withEnd = await Promise.all(seasons.map(async (s) => ({ s, end: lastDayOf(await loadPrograms(s.id, true).catch(() => [])) })));
  return (
    withEnd.find((x) => menuVisible(x.s, x.end, today))?.s ??
    withEnd.filter((x) => x.end && x.end >= today).sort((a, b) => a.end!.localeCompare(b.end!))[0]?.s ??
    seasons[0]
  );
}

// 頂端選單的冬夏令營入口（每頁都會用到，快取一小時；後台存檔會立即更新）
export type CampMenu = { href: string; label: string; season: CampSeason["season"] } | null;
export async function getCampMenu(): Promise<CampMenu> {
  const cfg = supabaseConfig();
  if (!cfg) return null;
  try {
    const sel =
      "slug,title,season,status,menu_mode,promo_from,camp_programs(published,plans(start_date,end_date),activity_runs(activity_slots(times,state)))";
    const res = await fetch(`${cfg.url}/rest/v1/camp_seasons?status=eq.published&menu_mode=neq.off&select=${sel}&order=year.desc`, {
      headers: authHeaders(cfg.key),
      next: { tags: [CAMP_TAG], revalidate: 3600 },
    });
    if (!res.ok) return null;
    type Row = Pick<CampSeason, "slug" | "title" | "season" | "status" | "menu_mode" | "promo_from"> & {
      camp_programs: {
        published: boolean;
        plans: { start_date: string | null; end_date: string | null } | null;
        activity_runs: { activity_slots: { times: { start: string }[]; state: string }[] } | null;
      }[];
    };
    const rows = (await res.json()) as Row[];
    const today = todayTw();
    for (const r of rows) {
      const ends = (r.camp_programs ?? [])
        .filter((p) => p.published)
        .flatMap((p) => {
          const st = (p.activity_runs?.activity_slots ?? []).filter((s) => s.state !== "cancelled").flatMap((s) => s.times ?? []);
          return st.length ? st.map((t) => isoToYmd(t.start)) : p.plans?.end_date ? [p.plans.end_date] : [];
        })
        .sort();
      if (menuVisible(r, ends.at(-1) ?? null, today))
        return { href: "/camp", label: `${SEASON_ICON[r.season]} ${SEASON_LABEL[r.season]}`, season: r.season };
    }
    return null;
  } catch {
    return null;
  }
}

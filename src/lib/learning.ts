// 孩子的學習歷程（伺服器用）：官網報名已收款的活動／冬夏令營＋老師補登的舊紀錄，依日期排好
import { sbGet } from "./supabase";

export type LearningRecord = {
  id: string;
  person_id: string;
  taken_on: string;
  title: string;
  category: string | null;
  lessons: number | null;
  note: string | null;
  source: "manual" | "import";
  created_at: string;
};

export type HistoryItem = {
  key: string;
  date: string; // YYYY-MM-DD（台灣日期）
  title: string;
  series: string | null;
  kind: "booking" | "camp" | "manual" | "import";
  upcoming: boolean; // 已收款、還沒上課
  lessons: number | null;
  note: string | null;
  runId?: string;
  recordId?: string;
};

export const HISTORY_KIND_LABEL: Record<HistoryItem["kind"], string> = {
  booking: "官網報名",
  camp: "冬夏令營",
  manual: "補登",
  import: "匯入",
};

const ymdFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
const twDate = (iso: string) => ymdFmt.format(new Date(iso));

// 補登表還沒建（migration 0042 還沒執行）時當作沒有紀錄，頁面照常顯示
export async function loadRecords(filter: string): Promise<LearningRecord[]> {
  return sbGet<LearningRecord[]>(`learning_records?${filter}`).catch(() => []);
}

export async function loadHistory(personId: string): Promise<HistoryItem[]> {
  const [bp, records] = await Promise.all([
    sbGet<{ booking_id: string }[]>(`activity_booking_people?person_id=eq.${personId}&select=booking_id`),
    loadRecords(`person_id=eq.${personId}&select=*&order=taken_on.desc`),
  ]);
  const bIds = [...new Set(bp.map((x) => x.booking_id))];
  const bookings = bIds.length
    ? await sbGet<{ id: string; run_id: string; slot_id: string; created_at: string }[]>(
        `activity_bookings?id=in.(${bIds.join(",")})&status=eq.paid&select=id,run_id,slot_id,created_at`,
      )
    : [];
  const runIds = [...new Set(bookings.map((b) => b.run_id))];
  const slotIds = [...new Set(bookings.map((b) => b.slot_id))];
  const [runs, slots, camps] = await Promise.all([
    runIds.length ? sbGet<{ id: string; title: string | null; theme_id: string }[]>(`activity_runs?id=in.(${runIds.join(",")})&select=id,title,theme_id`) : [],
    slotIds.length ? sbGet<{ id: string; first_start: string | null; label: string }[]>(`activity_slots?id=in.(${slotIds.join(",")})&select=id,first_start,label`) : [],
    runIds.length ? sbGet<{ run_id: string }[]>(`camp_programs?run_id=in.(${runIds.join(",")})&select=run_id`).catch(() => []) : [],
  ]);
  const themeIds = [...new Set(runs.map((r) => r.theme_id))];
  const themes = themeIds.length ? await sbGet<{ id: string; title: string; activity_id: string | null }[]>(`activity_themes?id=in.(${themeIds.join(",")})&select=id,title,activity_id`) : [];
  const actIds = [...new Set(themes.map((t) => t.activity_id).filter((x): x is string => !!x))];
  const acts = actIds.length ? await sbGet<{ id: string; title: string }[]>(`activities?id=in.(${actIds.join(",")})&select=id,title`).catch(() => []) : [];
  const campRuns = new Set(camps.map((c) => c.run_id));
  const today = twDate(new Date().toISOString());

  const items: HistoryItem[] = bookings.map((b) => {
    const run = runs.find((r) => r.id === b.run_id);
    const theme = themes.find((t) => t.id === run?.theme_id);
    const slot = slots.find((s) => s.id === b.slot_id);
    const date = twDate(slot?.first_start ?? b.created_at);
    const camp = campRuns.has(b.run_id);
    return {
      key: `b-${b.id}`,
      date,
      title: run?.title?.trim() || theme?.title || "（活動已刪除）",
      series: camp ? "冬夏令營" : (acts.find((a) => a.id === theme?.activity_id)?.title ?? null),
      kind: camp ? "camp" : "booking",
      upcoming: date > today,
      lessons: null,
      note: slot?.label || null,
      runId: b.run_id,
    };
  });
  for (const r of records) {
    items.push({
      key: `r-${r.id}`,
      date: r.taken_on,
      title: r.title,
      series: r.category,
      kind: r.source,
      upcoming: r.taken_on > today,
      lessons: r.lessons,
      note: r.note,
      recordId: r.id,
    });
  }
  return items.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

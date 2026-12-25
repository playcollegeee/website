// 後台活動報名：讀取資料、整理「要傳的私訊」清單（只在伺服器使用）
import { sbGet } from "@/lib/supabase";
import {
  bookingLink,
  buildGroupMessage,
  buildMessage,
  getSettings,
  slotsWithUsage,
  type Booking,
  type BookingPerson,
  type Notice,
  type NoticeKind,
  type Run,
  type SlotWithUsage,
  type Theme,
} from "@/lib/events";

export type FullBooking = Booking & { token: string; people: BookingPerson[]; notices: Notice[] };
export type RunDetail = { run: Run; theme: Theme; slots: SlotWithUsage[]; bookings: FullBooking[] };

export async function loadBookings(filter: string): Promise<FullBooking[]> {
  const bookings = await sbGet<(Booking & { token: string })[]>(`activity_bookings?${filter}&select=*&order=created_at`);
  if (bookings.length === 0) return [];
  const ids = bookings.map((b) => b.id).join(",");
  const [people, notices] = await Promise.all([
    sbGet<BookingPerson[]>(`activity_booking_people?booking_id=in.(${ids})&select=*&order=sort`),
    sbGet<Notice[]>(`activity_notices?booking_id=in.(${ids})&select=*&order=sent_at`),
  ]);
  return bookings.map((b) => ({ ...b, people: people.filter((p) => p.booking_id === b.id), notices: notices.filter((n) => n.booking_id === b.id) }));
}

export async function loadRunDetail(runId: string): Promise<RunDetail | null> {
  const run = (await sbGet<Run[]>(`activity_runs?id=eq.${runId}&select=*`))[0];
  if (!run) return null;
  const [themes, slots, bookings] = await Promise.all([
    sbGet<Theme[]>(`activity_themes?id=eq.${run.theme_id}&select=*`),
    slotsWithUsage([run.id]),
    loadBookings(`run_id=eq.${run.id}`),
  ]);
  const theme = themes[0];
  return { run, theme, slots, bookings };
}

export type QueueItem = {
  booking: FullBooking;
  ids: string[]; // 這則私訊包含的報名（一次報名多梯次會合併）
  camps: { runId: string; title: string }[]; // 合併時列出各梯
  kind: NoticeKind;
  title: string;
  text: string;
  runTitle: string;
  slotLabel: string;
  runId: string;
};

const has = (b: FullBooking, k: NoticeKind) => b.notices.some((n) => n.kind === k && n.channel === "dm");

// 依報名狀態算出「還沒傳的私訊」：收到報名 → 確定開課請匯款 → 報名完成 → 課前提醒；停課／取消
export function buildQueue(details: RunDetail[], settings: Record<string, string>, now = new Date()): QueueItem[] {
  const out: (QueueItem & { tpl: string; ctx: Parameters<typeof buildGroupMessage>[2][number] })[] = [];
  for (const d of details) {
    if (d.run.status === "draft") continue;
    for (const b of d.bookings) {
      const slot = d.slots.find((s) => s.id === b.slot_id) ?? null;
      const ctx = { booking: b, people: b.people, run: d.run, theme: d.theme, slot, link: bookingLink(b.code, b.token) };
      const push = (kind: NoticeKind, tpl: string, title: string, extra: Partial<typeof ctx> & { reason?: string; refund?: string } = {}) =>
        out.push({
          booking: b,
          ids: [b.id],
          camps: [],
          tpl,
          ctx,
          kind,
          title,
          text: buildMessage(tpl, settings, { ...ctx, ...extra }),
          runTitle: d.run.title?.trim() || d.theme.title,
          slotLabel: slot?.label ?? "",
          runId: d.run.id,
        });
      const started = slot?.first_start ? new Date(slot.first_start) <= now : false;
      if (["registered", "pending", "waitlist"].includes(b.status) && !has(b, "registered") && !started) {
        push("registered", "dm_registered", b.status === "waitlist" ? "收到報名（候補）" : "收到報名");
      }
      if (b.status === "pending" && d.run.pay_mode === "after_confirm" && slot?.state === "confirmed" && !has(b, "pay")) {
        push("pay", "dm_pay", "確定開課・請匯款");
      }
      if (b.status === "paid" && !has(b, "paid") && !started) push("paid", "dm_paid", "報名完成");
      if (b.status === "paid" && slot?.first_start && !has(b, "reminder")) {
        const ms = new Date(slot.first_start).getTime() - now.getTime();
        if (ms > 0 && ms <= (d.run.reminder_days || 2) * 86400_000 + 12 * 3600_000) push("reminder", "dm_reminder", "課前提醒");
      }
      if (["cancelled", "refunded"].includes(b.status) && !has(b, "cancelled") && slot?.state === "cancelled") {
        push("cancelled", "dm_cancelled", "停課通知", {
          reason: b.cancel_reason ?? undefined,
          refund: b.refund_amount ? `我們會退還 ${b.refund_amount.toLocaleString("en-US")} 元，請私訊提供退款帳號。` : "",
        });
      }
    }
  }
  // 同一次送出的多梯次（共用查詢金鑰）：同一種私訊合併成一則。課前提醒、停課通知各梯時間與原因不同，維持分開
  const groups = new Map<string, typeof out>();
  for (const q of out) {
    const key = ["registered", "pay", "paid"].includes(q.kind) ? `${q.kind}:${q.booking.token}` : `${q.kind}:${q.booking.id}`;
    groups.set(key, [...(groups.get(key) ?? []), q]);
  }
  return [...groups.values()].map((g) => {
    const byDate = [...g].sort((a, b) => (a.ctx.slot?.first_start ?? "").localeCompare(b.ctx.slot?.first_start ?? ""));
    const { tpl, ctx: _ctx, ...first } = byDate[0];
    void _ctx;
    if (g.length === 1) return first;
    return {
      ...first,
      ids: byDate.map((q) => q.booking.id),
      camps: byDate.map((q) => ({ runId: q.runId, title: q.runTitle })),
      title: `${byDate.some((q) => q.booking.status !== "waitlist") ? first.title.replace("（候補）", "") : first.title}・${g.length} 梯合併`,
      text: buildGroupMessage(tpl, settings, byDate.map((q) => q.ctx)),
    };
  });
}

// 單一活動頁也要能合併私訊：把同一次報名、報在其他梯次的資料一起載入
export async function loadTogetherDetails(d: RunDetail): Promise<RunDetail[]> {
  const tokens = [...new Set(d.bookings.map((b) => b.token))];
  if (tokens.length === 0) return [];
  const rows = await sbGet<{ run_id: string }[]>(`activity_bookings?token=in.(${tokens.join(",")})&run_id=neq.${d.run.id}&select=run_id`).catch(() => []);
  const all = await Promise.all([...new Set(rows.map((r) => r.run_id))].map((id) => loadRunDetail(id)));
  return all.filter((x): x is RunDetail => !!x).map((x) => ({ ...x, bookings: x.bookings.filter((b) => tokens.includes(b.token)) }));
}

// 所有非草稿、未結束太久的開課（給私訊清單用）
// 2026-12-25 加速：原本每個開課依序查 4～5 次資料庫（6 個開課約 25 次、要 2 秒以上），
// 改成所有開課一起查：開課 → 主題＋場次＋報名 → 參加者＋私訊紀錄，不管幾個開課都只要 3～4 輪
export async function loadActiveDetails(): Promise<RunDetail[]> {
  const runs = await sbGet<Run[]>("activity_runs?status=in.(open,closed)&select=*&order=created_at.desc");
  if (runs.length === 0) return [];
  const runIds = runs.map((r) => r.id);
  const themeIds = [...new Set(runs.map((r) => r.theme_id))];
  const [themes, slots, bookings] = await Promise.all([
    sbGet<Theme[]>(`activity_themes?id=in.(${themeIds.join(",")})&select=*`),
    slotsWithUsage(runIds),
    loadBookings(`run_id=in.(${runIds.join(",")})`),
  ]);
  const tm = new Map(themes.map((t) => [t.id, t]));
  const out: RunDetail[] = [];
  for (const run of runs) {
    const theme = tm.get(run.theme_id);
    if (!theme) continue;
    out.push({ run, theme, slots: slots.filter((s) => s.run_id === run.id), bookings: bookings.filter((b) => b.run_id === run.id) });
  }
  return out;
}

export async function loadQueue() {
  const [details, settings] = await Promise.all([loadActiveDetails(), getSettings()]);
  return { queue: buildQueue(details, settings), details, settings };
}

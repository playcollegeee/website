// 活動報名：伺服器端讀取資料（官網與後台共用）。只能在伺服器使用。
import { fmtDays, isoToYmd } from "./campTypes";
import { sbGet } from "./supabase";
import {
  ACTIVE_STATUSES,
  bookingDiscounts,
  fillTemplate,
  fmtTimes,
  money,
  priceText,
  savedText,
  runTitle,
  type Booking,
  type BookingPerson,
  type Run,
  type Slot,
  type SlotUsage,
  type Theme,
  type ThemePhoto,
} from "./eventTypes";
export * from "./eventTypes";

export type SlotWithUsage = Slot & { used: number; paid: number; waiting: number; left: number };
export type RunBundle = { run: Run; theme: Theme; slots: SlotWithUsage[] };

// 設定（匯款資訊、退費辦法、私訊範本…）
export async function getSettings(): Promise<Record<string, string>> {
  const rows = await sbGet<{ key: string; value: string }[]>("activity_settings?select=key,value").catch(() => []);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function slotsWithUsage(runIds: string[]): Promise<SlotWithUsage[]> {
  if (runIds.length === 0) return [];
  // 場次一律依上課日期排序（2026-12-18 使用者要求：主題頁、首頁卡片、後台都從早到晚列）
  const slots = await sbGet<Slot[]>(`activity_slots?run_id=in.(${runIds.join(",")})&select=*&order=first_start.asc.nullslast,sort`);
  if (slots.length === 0) return [];
  const usage = await sbGet<SlotUsage[]>(`activity_slot_usage?slot_id=in.(${slots.map((s) => s.id).join(",")})&select=*`);
  const u = new Map(usage.map((x) => [x.slot_id, x]));
  return slots.map((s) => {
    const x = u.get(s.id) ?? { used: 0, paid: 0, waiting: 0 };
    return { ...s, used: x.used, paid: x.paid, waiting: x.waiting, left: Math.max(0, s.capacity - x.used) };
  });
}

// 官網：工作坊總覽（列在總覽、顯示中的主題；依系列分區由頁面處理）
// 讀不到資料庫（本機預覽、資料庫暫時連不上）時用內建的 4 個主題，官網不會開天窗
export async function getGalleryThemes(): Promise<{ themes: Theme[]; openRunThemeIds: Set<string> }> {
  const themes = await sbGet<Theme[]>("activity_themes?published=eq.true&in_gallery=eq.true&select=*&order=sort,created_at").catch(() => null);
  if (!themes) return { themes: builtinThemes(), openRunThemeIds: new Set() };
  const runs = await sbGet<{ theme_id: string }[]>("activity_runs?status=eq.open&select=theme_id").catch(() => []);
  return { themes, openRunThemeIds: new Set(runs.map((r) => r.theme_id)) };
}

// 內建主題：activity_id 對應 activities.ts 內建系列的 id（builtin-順序）
function builtinThemes(): Theme[] {
  const base = {
    showcase: "none" as const,
    series: null,
    in_gallery: true,
    highlights: [],
    duration_text: null,
    includes_text: null,
    notes_text: null,
    cover_path: null,
    published: true,
  };
  return [
    { id: "builtin-t1", activity_id: "builtin-2", title: "萬聖節積木派對", slug: "halloween-party", audience_text: "3–6 歲幼兒（親子）", summary: "親子一起動手組裝獨一無二的「積木南瓜桶」，完成後提著自己做的南瓜桶「不給糖就搗蛋」，派對結束直接帶回家。", cover_url: "/workshops/halloween-1.webp", sort: 3 },
    { id: "builtin-t2", activity_id: "builtin-3", title: "小小調飲師", slug: "little-barista", audience_text: "3–7 歲幼兒（親子）", summary: "從繪本出發，親手組裝「積木攪拌機」，再變身小小調飲師，調出一杯真的飲品，從想像到實現。", cover_url: "/workshops/drink-1.webp", sort: 4 },
    { id: "builtin-t3", activity_id: "builtin-4", title: "飆速遙控計畫", slug: "rc-car", audience_text: "國小三年級以上", summary: "用三週的時間，從車體設計、3D 列印到組裝馬達與遙控器，親手打造一台專屬遙控車，最後來場競速對戰。", cover_url: "/workshops/rc-1.webp", sort: 1 },
    { id: "builtin-t4", activity_id: "builtin-4", title: "我的微縮城市計畫", slug: "mini-city", audience_text: "國小三年級以上", summary: "從觀察城市、畫草圖開始，用 3D 建模設計建築與街道，再列印、上色、組合成一座屬於自己的微縮城市。", cover_url: "/workshops/city-1.webp", sort: 2 },
  ].map((t) => ({ ...base, ...t }));
}

// 官網：一個主題屬於哪個系列（顯示中的才算）
export async function getSeriesOf(theme: Pick<Theme, "activity_id">): Promise<{ id: string; title: string } | null> {
  if (!theme.activity_id || !/^[0-9a-f-]{36}$/.test(theme.activity_id)) return null;
  const rows = await sbGet<{ id: string; title: string }[]>(`activities?id=eq.${theme.activity_id}&published=eq.true&select=id,title`).catch(() => []);
  return rows[0] ?? null;
}

// 官網：正在報名的活動（每一個開課＋場次）
export async function getOpenRuns(): Promise<RunBundle[]> {
  const runs = await sbGet<Run[]>("activity_runs?status=eq.open&select=*&order=created_at.desc").catch(() => []);
  if (runs.length === 0) return [];
  const themes = await sbGet<Theme[]>(`activity_themes?id=in.(${[...new Set(runs.map((r) => r.theme_id))].join(",")})&select=*`);
  const slots = await slotsWithUsage(runs.map((r) => r.id));
  const tm = new Map(themes.map((t) => [t.id, t]));
  return runs
    .filter((r) => tm.has(r.theme_id))
    .map((run) => ({ run, theme: tm.get(run.theme_id)!, slots: slots.filter((s) => s.run_id === run.id && s.state !== "cancelled") }))
    .sort((a, b) => (a.slots[0]?.first_start ?? "9").localeCompare(b.slots[0]?.first_start ?? "9"));
}

export async function getThemeBySlug(slug: string): Promise<{ theme: Theme; photos: ThemePhoto[]; runs: RunBundle[] } | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const theme = (await sbGet<Theme[]>(`activity_themes?slug=eq.${slug}&published=eq.true&select=*`).catch(() => []))[0];
  if (!theme) return null;
  const photos = await sbGet<ThemePhoto[]>(`activity_theme_photos?theme_id=eq.${theme.id}&select=*&order=sort,created_at`).catch(() => []);
  const runs = await sbGet<Run[]>(`activity_runs?theme_id=eq.${theme.id}&status=eq.open&select=*&order=created_at.desc`).catch(() => []);
  const slots = await slotsWithUsage(runs.map((r) => r.id)).catch(() => []);
  return {
    theme,
    photos,
    runs: runs.map((run) => ({ run, theme, slots: slots.filter((s) => s.run_id === run.id && s.state !== "cancelled") })),
  };
}

export async function getRunBundle(runId: string): Promise<RunBundle | null> {
  const run = (await sbGet<Run[]>(`activity_runs?id=eq.${runId}&select=*`).catch(() => []))[0];
  if (!run) return null;
  const theme = (await sbGet<Theme[]>(`activity_themes?id=eq.${run.theme_id}&select=*`))[0];
  if (!theme) return null;
  return { run, theme, slots: await slotsWithUsage([run.id]) };
}

// 家長的報名查詢頁：用報名編號＋連結金鑰找報名
export async function getBookingByToken(code: string, token: string) {
  if (!/^[A-Z0-9]{6}$/.test(code) || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const b = (await sbGet<(Booking & { token: string })[]>(`activity_bookings?code=eq.${code}&select=*`).catch(() => []))[0];
  if (!b || !safeEqual(b.token, token)) return null;
  const bundle = await getRunBundle(b.run_id);
  if (!bundle) return null;
  const people = await sbGet<BookingPerson[]>(`activity_booking_people?booking_id=eq.${b.id}&select=*&order=sort`);
  const slot = bundle.slots.find((s) => s.id === b.slot_id) ?? null;
  return { booking: b as Booking, people, ...bundle, slot };
}

// 同一次送出的其他報名（冬夏令營一次報名多梯次，2026-12-12）：共用同一個查詢金鑰，依建立順序
export async function getBookingsSentTogether(token: string, exceptId: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return [];
  const rows = await sbGet<(Booking & { token: string })[]>(`activity_bookings?token=eq.${token}&id=neq.${exceptId}&select=*&order=created_at`).catch(() => []);
  const list = rows.filter((r) => safeEqual(r.token, token));
  return Promise.all(
    list.map(async (b) => {
      const bundle = await getRunBundle(b.run_id);
      const slot = bundle?.slots.find((s) => s.id === b.slot_id) ?? null;
      return { booking: b as Booking, run: bundle?.run ?? null, theme: bundle?.theme ?? null, slot };
    }),
  );
}

// 比對金鑰（固定時間比較，避免被逐字猜測）
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// 報名編號：6 碼，去掉容易看錯的 0 O 1 I L
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newCode(): string {
  const a = crypto.getRandomValues(new Uint8Array(6));
  return [...a].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
}
export function newToken(): string {
  const a = crypto.getRandomValues(new Uint8Array(18));
  return Buffer.from(a).toString("base64url");
}

export function siteUrl(): string {
  return (process.env.SITE_URL || "https://playcollegeee.com").replace(/\/+$/, "");
}
export const bookingLink = (code: string, token: string) => `${siteUrl()}/signup/done/${code}?t=${token}`;

// 是否可以付款（顯示匯款資訊）：先登記後匯款的活動要等場次確定開課
export function canPay(b: Pick<Booking, "status">, run: Pick<Run, "pay_mode">, slot: Pick<Slot, "state"> | null): boolean {
  if (b.status !== "pending") return false;
  return run.pay_mode === "now" || slot?.state === "confirmed";
}

// 產生私訊稿
export function buildMessage(
  tplKey: string,
  settings: Record<string, string>,
  ctx: { booking: Booking; people: { name: string }[]; run: Run; theme: Theme; slot: Slot | null; link?: string; reason?: string; refund?: string },
): string {
  const { booking: b, run, theme, slot } = ctx;
  const payable = b.status === "pending" && (run.pay_mode === "now" || slot?.state === "confirmed");
  const vars: Record<string, string> = {
    家長: b.contact_name,
    參加者: ctx.people.map((p) => p.name).join("、"),
    活動: runTitle(run, theme),
    場次: slot ? `（${slot.label}）` : "",
    時間: slot ? fmtTimes(slot.times) : "",
    地點: slot ? [slot.venue, slot.address].filter(Boolean).join("，") : "",
    金額: money(b.amount),
    編號: b.code,
    匯款資訊: settings.bank?.trim() ?? "",
    付款說明:
      b.status === "waitlist"
        ? "目前名額已滿，已幫您登記候補，有名額會第一時間通知您。"
        : b.status === "registered"
          ? "確定開課後我們會再通知您匯款資訊，目前不用先匯款喔。"
          : payable
            ? `應繳金額：${bookingDiscounts(b).length ? priceText(b) : `${money(b.amount)} 元`}\n${settings.bank?.trim() ?? ""}\n匯款後請到這裡填帳號末五碼：${ctx.link ?? ""}`
            : "",
    連結: ctx.link ?? "",
    備註: theme.notes_text ?? "",
    原因: ctx.reason ?? "未達開課人數",
    退款說明: ctx.refund ?? "",
  };
  return fillTemplate(settings[tplKey] ?? "", vars);
}

type MessageCtx = { booking: Booking; people: { name: string }[]; run: Run; theme: Theme; slot: Slot | null; link?: string };

const shortDays = (s: Slot | null) => (s ? fmtDays([...new Set(s.times.map((t) => isoToYmd(t.start)))].sort()) : "");
const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => x?.trim()).filter((x): x is string => !!x))];

// 同一次報名多梯次：合併成一則私訊（2026-12-25 使用者要求）。沿用同一份範本，把各梯、優惠與總額填進去
export function buildGroupMessage(tplKey: string, settings: Record<string, string>, list: MessageCtx[]): string {
  const titles = list.map((x) => runTitle(x.run, x.theme));
  // 「2027 冬令營｜光劍覺醒計畫」→ 共同的前段當活動名稱，各梯只列後段
  const head = uniq(titles.map((t) => (t.includes("｜") ? t.split("｜")[0] : "")));
  const same = head.length === 1 && titles.every((t) => t.startsWith(`${head[0]}｜`));
  const names = same ? titles.map((t) => t.slice(head[0].length + 1)) : titles;
  const line = (x: MessageCtx, withPrice: boolean) =>
    `・${names[list.indexOf(x)]} ${shortDays(x.slot)}（編號 ${x.booking.code}）${withPrice ? `\n　${priceText(x.booking)}` : ""}`;

  const pay = list.filter((x) => canPay(x.booking, x.run, x.slot));
  const wait = list.filter((x) => x.booking.status === "waitlist");
  const later = list.filter((x) => !pay.includes(x) && !wait.includes(x));
  const merge = pay.length > 1 ? "可以合併成一筆匯款" : "";
  const total = money(pay.reduce((n, x) => n + x.booking.amount, 0));
  const bank = settings.bank?.trim() ?? "";
  // 查詢頁會列出同一次報名的每一梯，末五碼填一次就好，所以只放一個連結
  const link = (pay[0] ?? list[0]).link ?? "";
  const saved = savedText(pay.map((x) => x.booking));
  const detail = [...pay.map((x) => line(x, true)), ...(saved ? [saved] : [])].join("\n");
  const places = uniq(list.map((x) => (x.slot ? [x.slot.venue, x.slot.address].filter(Boolean).join("，") : "")));

  return fillTemplate(settings[tplKey] ?? "", {
    家長: list[0].booking.contact_name,
    參加者: uniq(list.flatMap((x) => x.people.map((p) => p.name))).join("、"),
    活動: same ? `${head[0]} ${list.length} 個梯次` : titles.join("、"),
    場次: "",
    時間: list.map((x, i) => `\n・${names[i]}：${x.slot ? fmtTimes(x.slot.times) : ""}`).join(""),
    地點: places.join("；"),
    金額: total,
    編號: list.map((x) => x.booking.code).join("、"),
    匯款資訊: [detail, merge, bank].filter(Boolean).join("\n"),
    付款說明: [
      pay.length ? `${detail}\n應繳總額：${total} 元${merge && `（${merge}）`}\n${bank}\n匯款後請到這裡填帳號末五碼，填一次就好：${link}` : "",
      later.length ? `以下梯次確定開課後會再通知匯款，目前不用先匯款：\n${later.map((x) => line(x, false)).join("\n")}` : "",
      wait.length ? `以下梯次目前名額已滿，已幫您登記候補，不用先匯款：\n${wait.map((x) => line(x, false)).join("\n")}` : "",
    ].filter(Boolean).join("\n"),
    連結: link,
    備註: uniq(list.map((x) => x.theme.notes_text)).join("\n"),
  });
}

export { ACTIVE_STATUSES };

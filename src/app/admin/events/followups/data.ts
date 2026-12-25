// 追蹤名單（2026-12-24，migration 0041）：算出「還沒付款」與「上過活動、還沒有下一步」的家庭。只在伺服器使用。
import { sbGet } from "@/lib/supabase";
import { bookingLink, canPay, fmtTimes, getSettings, money, priceText, runTitle, savedText, ymdTW, type Run, type Slot, type Theme } from "@/lib/events";
import { daysBetween, fmtMd, PRICE_KEY_EARLY, todayTw } from "@/lib/campTypes";
import { loadBookings, type FullBooking } from "../data";

export type FollowKind = "pay" | "after";
export type FollowUp = {
  booking_id: string;
  kind: FollowKind;
  state: "open" | "closed";
  contact_count: number;
  contacted_at: string | null;
  next_on: string | null;
  note: string | null;
};
export type FollowLine = { id: string; title: string; when: string; people: string; amount: number; price: string; runId: string };
export type FollowCard = {
  key: string;
  kind: FollowKind;
  ids: string[]; // 這張卡包含的報名
  familyId: string | null;
  name: string;
  phone: string;
  social: string | null;
  marketing: boolean;
  lines: FollowLine[];
  total: number;
  saved: string; // 多梯、朋友介紹優惠共折多少
  days: number; // 等了幾天／上完幾天
  earlyUntil: string | null; // 用早鳥價報名、早鳥還沒截止
  contactCount: number;
  contactedAt: string | null;
  nextOn: string | null;
  note: string | null;
  text: string; // 可複製的私訊稿
};
export type FollowGroup = { due: FollowCard[]; later: FollowCard[]; closed: FollowCard[] };
export type FollowData = { pay: FollowGroup; after: FollowGroup; ready: boolean };

const AFTER_DAYS = 90; // 上完活動 90 天內才列入
const addDays = (ymd: string, n: number) => new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
const endOf = (s: Slot | undefined) => {
  const ends = (s?.times ?? []).map((t) => t.end || t.start).filter(Boolean).sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
  return ends.at(-1) ?? s?.first_start ?? null;
};

export async function loadFollowups(now = new Date()): Promise<FollowData> {
  const today = todayTw(now);
  // ready＝0041 已執行；還沒執行時名單照樣看得到，只是不能記錄
  let ready = true;
  const [bookings, saved, settings] = await Promise.all([
    loadBookings("status=in.(registered,pending,paid)"),
    sbGet<FollowUp[]>("activity_followups?select=*").catch(() => {
      ready = false;
      return [] as FollowUp[];
    }),
    getSettings(),
  ]);
  const runIds = [...new Set(bookings.map((b) => b.run_id))];
  if (runIds.length === 0) return { pay: empty(), after: empty(), ready };
  const inRuns = `in.(${runIds.join(",")})`;
  const [runs, slots, themes, camps] = await Promise.all([
    sbGet<Run[]>(`activity_runs?id=${inRuns}&select=*`),
    sbGet<Slot[]>(`activity_slots?run_id=${inRuns}&select=*`),
    sbGet<Theme[]>("activity_themes?select=*"),
    sbGet<{ run_id: string; camp_seasons: { early_until: string | null } | null }[]>(`camp_programs?run_id=${inRuns}&select=run_id,camp_seasons(early_until)`).catch(() => []),
  ]);
  const runOf = new Map(runs.map((r) => [r.id, r]));
  const slotOf = new Map(slots.map((s) => [s.id, s]));
  const themeOf = new Map(themes.map((t) => [t.id, t]));
  const earlyOf = new Map(camps.map((c) => [c.run_id, c.camp_seasons?.early_until ?? null]));
  const savedOf = new Map(saved.map((f) => [`${f.kind}:${f.booking_id}`, f]));
  const who = (b: FullBooking) => b.family_id ?? b.phone; // 同一個家庭合併成一張卡
  const titleOf = (b: FullBooking) => {
    const r = runOf.get(b.run_id);
    const t = r && themeOf.get(r.theme_id);
    return r && t ? runTitle(r, t) : "活動";
  };

  // 還沒付款：現在應該匯款、還沒回填末五碼、活動還沒開始
  const unpaid = bookings.filter((b) => {
    const r = runOf.get(b.run_id);
    const s = slotOf.get(b.slot_id);
    if (!r || !s || r.status === "draft" || s.state === "cancelled" || b.pay_last5 || b.amount <= 0) return false;
    return canPay(b, r, s) && (!s.first_start || new Date(s.first_start) > now);
  });
  // 上過活動：已付款、最後一堂已結束；同一家庭還有沒結束的報名（或活動結束後又報名）就不用再邀
  const active = (b: FullBooking) => {
    const e = endOf(slotOf.get(b.slot_id));
    return !e || new Date(e) > now;
  };
  const after = bookings.filter((b) => {
    const e = endOf(slotOf.get(b.slot_id));
    if (b.status !== "paid" || !e || new Date(e) > now || slotOf.get(b.slot_id)?.state === "cancelled") return false;
    if (daysBetween(ymdTW(e), today) > AFTER_DAYS) return false;
    return !bookings.some((x) => x.id !== b.id && who(x) === who(b) && (active(x) || x.created_at > e));
  });

  function cards(kind: FollowKind, list: FullBooking[]): FollowGroup {
    const by = new Map<string, FullBooking[]>();
    for (const b of list) by.set(who(b), [...(by.get(who(b)) ?? []), b]);
    const out = empty();
    for (const [k, all] of by) {
      // 已標「不用追」的報名不擋住同一家庭後來的新報名
      const isClosed = (b: FullBooking) => savedOf.get(`${kind}:${b.id}`)?.state === "closed";
      const open = all.filter((b) => !isClosed(b));
      const bs = open.length ? open : all;
      const fs = bs.map((b) => savedOf.get(`${kind}:${b.id}`)).filter((f): f is FollowUp => !!f);
      const last = bs[bs.length - 1];
      const startOf = (b: FullBooking) => ymdTW(kind === "pay" ? b.created_at : endOf(slotOf.get(b.slot_id))!);
      const since = bs.map(startOf).sort()[0];
      const early = bs
        .filter((b) => b.price_key === PRICE_KEY_EARLY)
        .map((b) => earlyOf.get(b.run_id))
        .filter((d): d is string => !!d && d >= today)
        .sort()[0] ?? null;
      const card: FollowCard = {
        key: `${kind}:${k}`,
        kind,
        ids: bs.map((b) => b.id),
        familyId: last.family_id,
        name: last.contact_name,
        phone: last.phone,
        social: last.social_name,
        marketing: bs.some((b) => b.marketing),
        lines: bs.map((b) => ({
          id: b.id,
          title: titleOf(b),
          when: fmtTimes(slotOf.get(b.slot_id)?.times ?? []).split("；")[0],
          people: b.people.map((p) => p.name).join("、"),
          amount: b.amount,
          price: priceText(b),
          runId: b.run_id,
        })),
        total: bs.reduce((n, b) => n + b.amount, 0),
        saved: savedText(bs),
        days: daysBetween(since, today),
        earlyUntil: early,
        contactCount: Math.max(0, ...fs.map((f) => f.contact_count)),
        contactedAt: fs.map((f) => f.contacted_at).filter((x): x is string => !!x).sort().at(-1) ?? null,
        nextOn: fs.map((f) => f.next_on).filter((x): x is string => !!x).sort().at(-1) ?? null,
        note: fs.map((f) => f.note).find(Boolean) ?? null,
        text: "",
      };
      card.text = kind === "pay" ? payText(card, bs, settings.bank?.trim() ?? "") : afterText(card);
      if (!open.length) out.closed.push(card);
      // 沒聯絡過的：報名或上完課隔天起列入「該聯絡」
      else if (card.nextOn ? card.nextOn <= today : card.days >= 1) out.due.push(card);
      else out.later.push({ ...card, nextOn: card.nextOn ?? addDays(today, 1) });
    }
    const rank = (c: FollowCard) => (c.earlyUntil ? 0 : 1);
    out.due.sort((a, b) => rank(a) - rank(b) || b.days - a.days);
    out.later.sort((a, b) => (a.nextOn ?? "").localeCompare(b.nextOn ?? ""));
    return out;
  }
  return { pay: cards("pay", unpaid), after: cards("after", after), ready };
}

const empty = (): FollowGroup => ({ due: [], later: [], closed: [] });

function payText(c: FollowCard, bs: FullBooking[], bank: string): string {
  return [
    `${c.name}您好～這裡是玩學院😊`,
    "想跟您確認一下，這筆報名還需要幫您保留名額嗎？",
    ...bs.map((b, i) => `・${c.lines[i].title}（${c.lines[i].people}，編號 ${b.code}）\n　${c.lines[i].price}`),
    ...(c.earlyUntil ? [`早鳥價到 ${fmtMd(c.earlyUntil)}截止，提醒您留意一下時間。`] : []),
    ...(c.saved ? [c.saved] : []),
    `應繳金額：${bs.length > 1 ? "共 " : ""}${money(c.total)} 元${bs.length > 1 ? "（可以合併成一筆匯款）" : ""}`,
    ...(bank ? [bank] : []),
    "匯款後請到這裡填帳號末五碼：",
    // 同一次報名的多梯共用一個查詢頁，末五碼填一次就好
    ...bs.filter((b, i) => bs.findIndex((x) => x.token === b.token) === i).map((b) => bookingLink(b.code, b.token)),
    "如果已經匯款，或是時間上不方便，都可以直接回覆我們喔！",
  ].join("\n");
}

function afterText(c: FollowCard): string {
  const l = c.lines[c.lines.length - 1];
  return [
    `${c.name}您好～這裡是玩學院😊`,
    `謝謝${l.people}來參加「${l.title}」！回家後有跟您分享嗎？想聽聽孩子和您的感想。`,
    // 沒同意收課程資訊的家庭只關心感想，不推課
    ...(c.marketing ? ["如果孩子有興趣繼續玩，也可以跟我們說喜歡哪個部分，我們再推薦適合的課程給您。"] : []),
    "有任何想法都可以直接回覆我們，謝謝您！",
  ].join("\n");
}

// 今天該聯絡的家庭數（首頁與活動報名頁提醒用）
export async function followupDueCount(): Promise<number> {
  const d = await loadFollowups().catch(() => null);
  return d ? d.pay.due.length + d.after.due.length : 0;
}

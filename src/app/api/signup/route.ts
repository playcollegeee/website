import { NextResponse } from "next/server";
import { ACTIVITY_CONSENT_VERSION } from "@/lib/consent";
import { getRunBundle, newCode, newToken, runTitle } from "@/lib/events";
import { campAllowedPriceKeys, getCampOfRun, multiDiscountAt } from "@/lib/camps";
import { sbFetch, supabaseConfig, isUuid } from "@/lib/supabase";
import { notifyManagers } from "@/lib/push";
import { TOO_MANY, allow, clientIp } from "@/lib/rateLimit";
import { normPromo } from "@/lib/promo";
import { saveMetaSignals } from "@/lib/metaCapi";

// 活動報名：驗證後交給資料庫函式 book_activity()（鎖住場次、檢查名額、建名單、建報名）
const PHONE = /^[0-9+\-()\s]{8,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "資料格式錯誤" }, { status: 400 });
  }
  if (clean(b.website, 200)) return NextResponse.json({ ok: true, code: "", link: "" }); // 防機器人欄位
  if (!supabaseConfig()) return NextResponse.json({ error: "線上報名尚在設定中" }, { status: 503 });
  if (!(await allow("signup", clientIp(req.headers)))) return NextResponse.json({ error: TOO_MANY }, { status: 429 });

  const runId = clean(b.runId, 40);
  const slotId = clean(b.slotId, 40);
  if (!isUuid(runId) || !isUuid(slotId)) return NextResponse.json({ error: "請選擇場次" }, { status: 400 });
  const bundle = await getRunBundle(runId);
  if (!bundle || bundle.run.status !== "open") return NextResponse.json({ error: "這個活動目前沒有開放報名" }, { status: 400 });
  const { run, theme } = bundle;
  if (!bundle.slots.some((s) => s.id === slotId)) return NextResponse.json({ error: "請選擇場次" }, { status: 400 });

  const phone = clean(b.phone, 20);
  const email = clean(b.email, 120);
  const socialName = clean(b.socialName, 60);
  if (!PHONE.test(phone)) return NextResponse.json({ error: "手機號碼格式看起來不正確" }, { status: 400 });
  if (!EMAIL.test(email)) return NextResponse.json({ error: "請填寫正確的 Email，報名通知會寄到這裡" }, { status: 400 });
  if (!socialName) return NextResponse.json({ error: "請填寫私訊粉專／IG 用的名字，方便我們對帳與通知" }, { status: 400 });
  if (b.refundAck !== true) return NextResponse.json({ error: "請閱讀並勾選取消與退費辦法" }, { status: 400 });
  if (b.consent !== true) return NextResponse.json({ error: "請閱讀並勾選個資告知同意" }, { status: 400 });

  // 參加者
  const rawPeople = Array.isArray(b.people) ? b.people.slice(0, 20) : [];
  const people = rawPeople.map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    let kind = o.kind === "adult" ? "adult" : "child";
    if (run.who === "adult") kind = "adult";
    if (run.who === "kids" || run.who === "family") kind = "child";
    const g = typeof o.grade === "string" || typeof o.grade === "number" ? Number(o.grade) : NaN;
    const care = clean(o.careNotes, 300);
    return {
      kind,
      name: clean(o.name, 40),
      grade: kind === "child" && Number.isInteger(g) && g >= (theme.grade_min ?? -3) && g <= (theme.grade_max ?? 12) ? g : null,
      care_notes: care,
      care_consent: !!care && o.careConsent === true,
    };
  });
  if (people.length === 0 || people.some((p) => !p.name)) return NextResponse.json({ error: "請填寫每一位參加者的姓名" }, { status: 400 });
  if (people.some((p) => p.kind === "child" && p.grade === null)) return NextResponse.json({ error: "請選擇年級（要在這個活動適合的年級範圍內）" }, { status: 400 });
  // 報名表不另外問家長姓名：有大人參加就用大人的名字，否則用「孩子名＋爸爸媽媽」當聯絡人稱呼（私訊開頭：王小明爸爸媽媽您好～）
  const contactName = (people.find((p) => p.kind === "adult")?.name ?? `${people[0].name}爸爸媽媽`).slice(0, 40);
  // 方案與份數（可複選）
  const rawItems = Array.isArray(b.items) ? b.items.slice(0, 10) : [];
  const items = rawItems
    .map((it) => {
      const o = (it ?? {}) as Record<string, unknown>;
      return { key: clean(o.key, 40), qty: Math.min(Math.max(Math.round(Number(o.qty) || 0), 0), 10) };
    })
    .filter((it) => it.qty > 0 && run.prices.some((p) => p.key === it.key));
  if (items.length === 0) return NextResponse.json({ error: "請選擇報名方案與份數" }, { status: 400 });
  // 冬夏令營：早鳥期間只能用早鳥價、過了只能用正常價格（2026-11-29）
  const campKeys = await campAllowedPriceKeys(run.id, run.prices);
  if (campKeys && items.some((it) => !campKeys.has(it.key)))
    return NextResponse.json({ error: "早鳥優惠時間已經變動，請重新整理頁面後再送出" }, { status: 400 });
  if (people.some((p) => p.care_notes && !p.care_consent)) return NextResponse.json({ error: "填寫注意事項時，請勾選同意記錄" }, { status: 400 });

  // 自訂題目
  const rawAnswers = (b.answers ?? {}) as Record<string, unknown>;
  const answers: Record<string, string> = {};
  for (const q of run.questions ?? []) {
    const v = clean(rawAnswers[q.key], 300);
    if (q.required && !v) return NextResponse.json({ error: `請回答「${q.label}」` }, { status: 400 });
    if (v && q.type === "choice" && q.options && !q.options.includes(v)) return NextResponse.json({ error: `「${q.label}」的選項不正確` }, { status: 400 });
    if (v) answers[q.key] = v;
  }

  // 冬夏令營一次報名多梯次（2026-12-12 使用者要求）：同一份資料，另外勾選的梯次各建一筆報名，共用同一個查詢金鑰
  // 先把每一梯都檢查過才開始建立，避免報到一半才發現資料不符
  const extras: { runId: string; slotId: string; title: string; items: { key: string; qty: number }[]; answers: Record<string, string> }[] = [];
  let discounts: number[] = []; // 多梯優惠：第二梯、第三梯起每人折抵（這一季後台設定，2026-12-12）
  const rawAlso = Array.isArray(b.also) ? b.also.slice(0, 6) : [];
  if (rawAlso.length > 0) {
    const mainCamp = await getCampOfRun(run.id);
    if (!mainCamp) return NextResponse.json({ error: "只有冬夏令營可以一次報名多個梯次" }, { status: 400 });
    discounts = mainCamp.multiDiscounts;
    const seatsMain = people.length;
    for (const a of rawAlso) {
      const o = (a ?? {}) as Record<string, unknown>;
      const xRunId = clean(o.runId, 40);
      const xSlotId = clean(o.slotId, 40);
      if (!isUuid(xRunId) || !isUuid(xSlotId) || xRunId === run.id || extras.some((x) => x.runId === xRunId)) continue;
      const xCamp = await getCampOfRun(xRunId);
      const xb = await getRunBundle(xRunId);
      const xTitle = xb ? runTitle(xb.run, xb.theme) : "其他梯次";
      if (!xCamp || xCamp.slug !== mainCamp.slug || !xCamp.published || !xb || xb.run.status !== "open")
        return NextResponse.json({ error: `「${xTitle}」目前沒有開放報名，請取消勾選後再送出` }, { status: 400 });
      if (xb.run.deadline && new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" }) > xb.run.deadline)
        return NextResponse.json({ error: `「${xTitle}」報名已截止，請取消勾選後再送出` }, { status: 400 });
      if (!xb.slots.some((s) => s.id === xSlotId && s.state !== "cancelled"))
        return NextResponse.json({ error: `「${xTitle}」的場次已變動，請重新整理頁面後再送出` }, { status: 400 });
      // 年級要在那一梯的範圍內
      const tm = xb.theme;
      if (people.some((p) => p.kind === "child" && p.grade !== null && (p.grade < (tm.grade_min ?? -3) || p.grade > (tm.grade_max ?? 12))))
        return NextResponse.json({ error: `「${xTitle}」不適合這個年級，請取消勾選後再送出` }, { status: 400 });
      // 方案：用那一梯現在能報的價格（早鳥期間早鳥價、過了正常價格），人數和這次填的一樣
      const keys = await campAllowedPriceKeys(xRunId, xb.run.prices);
      const price = xb.run.prices.find((p) => (keys ? keys.has(p.key) : true) && Math.max(p.seats, 1) === 1);
      if (!price) return NextResponse.json({ error: `「${xTitle}」還沒有設定報名價格，請取消勾選後再送出` }, { status: 400 });
      // 自訂題目：沿用這次填的答案（同樣題目）
      const xAnswers: Record<string, string> = {};
      for (const q of xb.run.questions ?? []) {
        const v = clean(rawAnswers[q.key], 300);
        if (q.required && !v) return NextResponse.json({ error: `「${xTitle}」需要回答「${q.label}」，請個別報名或私訊我們` }, { status: 400 });
        if (v && (q.type !== "choice" || !q.options || q.options.includes(v))) xAnswers[q.key] = v;
      }
      extras.push({ runId: xRunId, slotId: xSlotId, title: xTitle, items: [{ key: price.key, qty: seatsMain }], answers: xAnswers });
    }
  }

  const token = newToken();
  const base = {
    contact_name: contactName,
    phone,
    email,
    social_name: socialName,
    token,
    photo_ok: b.photoOk === true,
    marketing: b.marketing === true,
    consent_version: ACTIVITY_CONSENT_VERSION,
    message: clean(b.message, 1000),
    people,
    // 朋友介紹優惠碼（2026-12-14）：每一梯都帶同一組碼，能不能折、折多少由資料庫函式決定
    promo_code: normPromo(b.promoCode),
  };
  const first = await book({ ...base, slot_id: slotId, items, answers });
  if (!first.ok) return NextResponse.json({ error: first.error }, { status: first.status });
  // 其他梯次：一梯失敗（例如剛好額滿又不能候補）不影響已經報好的，查詢頁會列出沒報到的梯次
  const miss: string[] = [];
  const codes = [first.code];
  for (const [i, x] of extras.entries()) {
    const r = await book({ ...base, slot_id: x.slotId, items: x.items, answers: x.answers, discount: multiDiscountAt(discounts, i) });
    if (!r.ok) miss.push(x.runId);
    else codes.push(r.code);
  }
  // Meta 廣告成效：暫存瀏覽器編號，確認收款時送「購買」（不含個資，失敗不影響報名）
  await saveMetaSignals(codes, b.meta, req.headers);
  // 新報名手機推播（2026-12-25 使用者回報收不到報名通知）：通知在職的管理員與行政，點了打開「要傳的私訊」
  // 只放活動名稱與梯數，不放孩子姓名；在背景送出，失敗不影響家長報名
  const done = [runTitle(run, theme), ...extras.filter((x) => !miss.includes(x.runId)).map((x) => x.title)];
  notifyManagers({
    title: first.status === "waitlist" ? "新報名（候補）" : "新報名",
    body: done.length > 1 ? `${done[0]} 等 ${done.length} 梯有新報名，記得傳「收到報名」私訊` : `${done[0]} 有新報名，記得傳「收到報名」私訊`,
    url: "/admin/events/messages",
    tag: `signup-${first.code}`,
  });
  return NextResponse.json({
    ok: true,
    code: first.code,
    status: first.status,
    link: `/signup/done/${first.code}?t=${token}${miss.length ? `&miss=${miss.join(",")}` : ""}`,
  });
}

// 建立一筆報名（報名編號撞號就換一個再試）
async function book(p: Record<string, unknown>): Promise<{ ok: true; code: string; status: string } | { ok: false; error: string; status: number }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = newCode();
    const res = await sbFetch("rpc/book_activity", { method: "POST", body: JSON.stringify({ p: { ...p, code } }) });
    if (res.ok) {
      const r = (await res.json()) as { code: string; status: string; amount: number };
      return { ok: true, code: r.code, status: r.status };
    }
    const err = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
    if (err.code === "23505" && /code/.test(err.message ?? "")) continue; // 報名編號撞號，換一個再試
    // 資料庫函式丟出的訊息（例如「這個場次已額滿」）直接給家長看；其他錯誤不外露
    const msg = err.code === "P0001" && err.message ? err.message : "送出失敗，請稍後再試或私訊粉專";
    return { ok: false, error: msg, status: 400 };
  }
  return { ok: false, error: "送出失敗，請稍後再試", status: 500 };
}

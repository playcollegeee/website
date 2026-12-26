"use client";

import { useEffect, useMemo, useState } from "react";
import { burstConfetti } from "@/lib/confetti";
import { META_PIXEL_ID, metaCookies, trackMeta } from "@/lib/metaPixel";
import { useSignupSteps } from "./useSignupSteps";
import { ACTIVITY_CONSENT_NOTICE } from "@/lib/consent";
import { multiDiscountAt, PRICE_KEY_EARLY } from "@/lib/campTypes";
import { normPromo, promoApplies, type PromoPreview } from "@/lib/promo";
import { gradesInRange, money, type Price, type Question, type Unit, type Who } from "@/lib/eventTypes";

// 官網活動報名表：選場次 → 選方案 → 填參加者 → 聯絡方式 → 須知與同意
export type SignupSlot = {
  id: string;
  label: string;
  timesText: string;
  place: string;
  left: number;
  capacity: number;
  waitlist: boolean;
  confirmed: boolean;
};
// 冬夏令營一次報名多梯次（2026-12-12 使用者要求）：同一季其他開放中的梯次，勾選後用同一份資料一起報名
export type ExtraCamp = {
  runId: string;
  slotId: string;
  title: string;
  daysText: string;
  amount: number; // 現在能報的每人價格（早鳥期間是早鳥價）
  priceLabel: string;
  left: number;
  waitlist: boolean;
  early?: boolean; // 現在是早鳥價（不能併用的優惠碼不折）
};
// grade：年級數字的字串；大人小孩都可以的活動多一個 "adult"（成人）
type PersonRow = { name: string; grade: string; care: string; careConsent: boolean; showCare: boolean };

const emptyPerson = (): PersonRow => ({ name: "", grade: "", care: "", careConsent: false, showCare: false });
const MAX_SEATS = 12;

export default function SignupForm({
  runId,
  who,
  unit,
  payMode,
  prices,
  questions,
  slots,
  refundText,
  gradeMin,
  gradeMax,
  extraCamps = [],
  multiDiscounts = [],
}: {
  runId: string;
  who: Who;
  unit: Unit;
  payMode: "now" | "after_confirm";
  prices: Price[];
  questions: Question[];
  slots: SignupSlot[];
  refundText: string;
  gradeMin?: number | null;
  gradeMax?: number | null;
  extraCamps?: ExtraCamp[];
  multiDiscounts?: number[]; // 多梯優惠：一起報的第二梯、第三梯起每人折抵
}) {
  const unitLabel = unit === "group" ? "組" : "位";
  const steps = useSignupSteps(runId); // 匿名統計填到哪一步（不含填寫內容）
  const [slotId, setSlotId] = useState(slots.length === 1 ? slots[0].id : "");
  // 每個方案各選幾份（可以混搭，例如兩人同行 1 份＋單人 1 份）。
  // 預設先選 1 份（只有一個方案就選它；好幾個方案時選第一個一人份、非舊生限定的方案），
  // 參加者欄位一開始就出現，家長不用先研究 ＋／− 才能往下填（2026-12-10 報名完成率改善）
  const [qtys, setQtys] = useState<Record<string, number>>(() => {
    const first = prices.length === 1 ? prices[0] : prices.find((p) => p.seats <= 1 && !p.returning_only);
    return first ? { [first.key]: 1 } : {};
  });
  const seats = prices.reduce((n, p) => n + (qtys[p.key] ?? 0) * Math.max(p.seats, 1), 0);
  const mainTotal = prices.reduce((n, p) => n + (qtys[p.key] ?? 0) * p.amount, 0);
  const [also, setAlso] = useState<string[]>([]);
  // 名額不夠又不能候補的梯次不能勾（人數變多時自動取消）
  const tooFew = (c: ExtraCamp) => !c.waitlist && c.left < Math.max(seats, 1);
  // 依勾選順序：第一個勾的是第二梯、再來是第三梯（伺服器也照這個順序建立報名、計算折扣）
  const alsoCamps = also.map((id) => extraCamps.find((c) => c.runId === id)).filter((c): c is ExtraCamp => !!c && !tooFew(c));
  const offOf = (c: ExtraCamp) => {
    const i = alsoCamps.indexOf(c);
    return multiDiscountAt(multiDiscounts, i >= 0 ? i : alsoCamps.length);
  };
  const saved = alsoCamps.reduce((n, c) => n + Math.min(c.amount, offOf(c)) * seats, 0);
  // 朋友介紹優惠碼（2026-12-14）：每位參加者折固定金額；不能併用的碼遇到早鳥價或多梯優惠就不折（伺服器同一套規則）
  const [promo, setPromo] = useState<PromoPreview | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoMsg, setPromoMsg] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const mainEarly = prices.some((p) => p.key === PRICE_KEY_EARLY && (qtys[p.key] ?? 0) > 0);
  // 每個活動／梯次的折抵金額不同（後台各自設定）
  const promoOf = (id: string) => promo?.amounts[id] ?? 0;
  const mainPromo = promo && promoApplies(promo, mainEarly, 0) ? Math.min(mainTotal, promoOf(runId) * seats) : 0;
  const promoSaved =
    mainPromo +
    alsoCamps.reduce((n, c) => {
      if (!promo || !promoApplies(promo, !!c.early, offOf(c))) return n;
      return n + Math.min(Math.max(0, c.amount - offOf(c)), promoOf(c.runId)) * seats;
    }, 0);
  const promoIdle = !!promo && seats > 0 && promoSaved === 0;
  const total = mainTotal + alsoCamps.reduce((n, c) => n + Math.max(0, c.amount - offOf(c)) * seats, 0) - promoSaved;

  async function applyPromo(raw: string) {
    const code = normPromo(raw);
    setPromoMsg("");
    if (!code) return setPromoMsg("請輸入優惠碼");
    setPromoBusy(true);
    try {
      const res = await fetch("/api/promo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, runId, runIds: extraCamps.map((c) => c.runId) }) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; promo?: PromoPreview };
      if (!res.ok || !data.promo) throw new Error(data.error ?? "找不到這組優惠碼");
      setPromo(data.promo);
      setPromoInput(data.promo.code);
    } catch (err) {
      setPromo(null);
      setPromoMsg(err instanceof Error ? err.message : "找不到這組優惠碼");
    } finally {
      setPromoBusy(false);
    }
  }
  // 朋友分享的報名連結可以帶 ?promo=代碼，打開就自動套用
  useEffect(() => {
    const code = normPromo(new URLSearchParams(window.location.search).get("promo"));
    if (!code) return;
    setPromoOpen(true);
    setPromoInput(code);
    void applyPromo(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const d2 = multiDiscountAt(multiDiscounts, 0);
  const d3 = multiDiscountAt(multiDiscounts, 1);
  const picked = prices.filter((p) => (qtys[p.key] ?? 0) > 0);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const grades = gradesInRange(gradeMin, gradeMax);
  function bump(key: string, d: number) {
    const p = prices.find((x) => x.key === key);
    if (d > 0 && p && seats + Math.max(p.seats, 1) > MAX_SEATS) return;
    steps.touch();
    // 用前一次的值計算，連續快速按也不會漏掉
    setQtys((q) => ({ ...q, [key]: Math.max(0, Math.min(10, (q[key] ?? 0) + d)) }));
  }
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const slot = slots.find((s) => s.id === slotId);
  const byDate = slots.length > 1;
  const willWait = !!slot && slot.left < seats;

  // 參加者欄位數跟著方案與份數變
  const rows = useMemo(() => {
    if (people.length === seats) return people;
    return Array.from({ length: seats }, (_, i) => people[i] ?? emptyPerson());
  }, [people, seats]);

  function setRow(i: number, patch: Partial<PersonRow>) {
    setPeople(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  // 錯誤訊息在表單最下面，手機上家長看不到是哪裡漏填：顯示訊息並捲到該區塊
  function fail(msg: string, sectionId?: string) {
    setError(msg);
    if (sectionId) document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!slotId) return fail("請先選擇要參加的場次（日期）", "su-sec-slot");
    if (seats === 0) return fail("請選擇報名方案與份數", "su-sec-plan");
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "");
    const answers: Record<string, string> = {};
    for (const q of questions) answers[q.key] = s(`q_${q.key}`);
    const payload = {
      runId,
      slotId,
      items: picked.map((p) => ({ key: p.key, qty: qtys[p.key] })),
      also: alsoCamps.map((c) => ({ runId: c.runId, slotId: c.slotId })),
      people: rows.map((r) => {
        const adult = who === "adult" || r.grade === "adult";
        return { kind: adult ? "adult" : "child", name: r.name, grade: adult ? "" : r.grade, careNotes: r.care, careConsent: r.careConsent };
      }),
      phone: s("phone"),
      email: s("email"),
      socialName: s("socialName"),
      answers,
      message: s("message"),
      refundAck: f.get("refundAck") === "on",
      consent: f.get("consent") === "on",
      photoOk: f.get("photoOk") === "on",
      marketing: f.get("marketing") === "on",
      website: s("website"),
      promoCode: promo?.code ?? "",
      // Meta 瀏覽器編號：確認收款時用來把「購買」配回同一位廣告訪客（不含任何個資）
      meta: metaCookies(),
    };
    setSending(true);
    steps.send(7);
    try {
      const res = await fetch("/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; link?: string; code?: string };
      if (!res.ok || !data.link) throw new Error(data.error ?? "送出失敗");
      // Meta「潛在客戶」：只送報名編號當事件編號，不送姓名、電話等資料
      if (data.code) trackMeta("Lead", { content_category: "活動報名" }, `lead-${data.code}`);
      if (META_PIXEL_ID) await new Promise((r) => setTimeout(r, 300)); // 讓事件送出去再換頁
      steps.send(8);
      burstConfetti(window.innerWidth / 2, window.innerHeight * 0.4, 140);
      window.location.href = data.link;
    } catch (err) {
      steps.send(7, ["server"]);
      setError(err instanceof Error ? err.message : "送出失敗");
      setSending(false);
    }
  }

  return (
    <form ref={steps.formRef} className="form su-form" onSubmit={onSubmit} onChange={steps.touch}>
      <fieldset id="su-sec-slot">
        <legend>1　選場次{slots.length > 1 ? "（挑一場）" : ""}</legend>
        <div className="su-options">
          {slots.map((sl) => {
            const full = sl.left <= 0;
            const disabled = full && !sl.waitlist;
            return (
              <label key={sl.id} className={`su-option ${slotId === sl.id ? "on" : ""} ${disabled ? "off" : ""}`}>
                <input type="radio" name="slot" value={sl.id} checked={slotId === sl.id} disabled={disabled} onChange={() => setSlotId(sl.id)} />
                {/* 好幾個場次時日期放大當標題，家長一眼挑日期（2026-12-09） */}
                <span className="su-option-main">
                  {byDate ? <strong>{sl.timesText}</strong> : <strong>{sl.label}</strong>}
                  {byDate ? <small>{[sl.label, sl.place].filter(Boolean).join("・")}</small> : <small>{sl.timesText}</small>}
                  {!byDate && sl.place && <small>{sl.place}</small>}
                </span>
                <span className={`su-left ${full ? "full" : ""}`}>
                  {full ? (sl.waitlist ? "額滿・可候補" : "額滿") : sl.left <= 3 ? `剩 ${sl.left} ${unitLabel}` : "名額充足"}
                  {sl.confirmed && <em>確定開課</em>}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset id="su-sec-plan">
        <legend>2　選方案與份數</legend>
        <div className="su-options">
          {prices.map((p) => {
            const n = qtys[p.key] ?? 0;
            return (
              <div key={p.key} className={`su-option su-plan ${n > 0 ? "on" : ""}`}>
                <span className="su-option-main">
                  <strong>{p.label}</strong>
                  <small>
                    {p.seats > 1 ? `一份含 ${p.seats} ${unitLabel}` : `每${unitLabel === "組" ? "組" : "人"}`}
                    {p.returning_only ? "・參加過玩學院活動的舊生" : ""}
                  </small>
                </span>
                <span className="su-price">${money(p.amount)}</span>
                <span className="su-step">
                  <button type="button" onClick={() => bump(p.key, -1)} disabled={n === 0} aria-label={`${p.label} 減少一份`}>−</button>
                  <output aria-label={`${p.label} 份數`}>{n}</output>
                  <button type="button" onClick={() => bump(p.key, 1)} disabled={seats + Math.max(p.seats, 1) > MAX_SEATS} aria-label={`${p.label} 增加一份`}>＋</button>
                </span>
              </div>
            );
          })}
        </div>
        <p className="hint su-plan-sum" role="status">
          {seats === 0
            ? "按 ＋ 選擇份數，不同方案可以一起選。例如 3 人參加：兩人同行 1 份＋單人 1 份。"
            : `已選 ${picked.map((p) => `${p.label} × ${qtys[p.key]}`).join("＋")}，共 ${seats} ${unitLabel}，$${money(mainTotal)}${prices.length > 1 ? "。人數不同請按 ＋／− 調整。" : ""}`}
        </p>
      </fieldset>

      {extraCamps.length > 0 && (
        <fieldset id="su-sec-also" className="su-also">
          <legend>＋ 也想參加其他梯次？（選填）</legend>
          <p className="hint">勾選後送出時會一起報名，參加者、聯絡方式都用這一份，不用再填一次；匯款可以合併成一筆。</p>
          {d2 > 0 && (
            <p className="su-also-off">
              🎁 多梯優惠：一起報名的第二梯每人折 ${money(d2)}
              {extraCamps.length > 1 && d3 > 0 ? `、第三梯折 $${money(d3)}` : ""}
            </p>
          )}
          <div className="su-options">
            {extraCamps.map((c) => {
              const off = tooFew(c);
              const on = also.includes(c.runId) && !off;
              const full = c.left <= 0;
              const wait = on && seats > 0 && c.left < seats;
              return (
                <label key={c.runId} className={`su-option ${on ? "on" : ""} ${off ? "off" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={off}
                    onChange={(e) => setAlso((a) => (e.target.checked ? [...a, c.runId] : a.filter((x) => x !== c.runId)))}
                  />
                  <span className="su-option-main">
                    <strong>{c.title}</strong>
                    <small>{c.daysText}</small>
                    <small>
                      {offOf(c) > 0 ? (
                        <>多梯優惠 <b>${money(Math.max(0, c.amount - offOf(c)))}</b> <s>${money(c.amount)}</s></>
                      ) : (
                        <>{c.priceLabel} ${money(c.amount)}</>
                      )}
                      {seats > 1 ? ` × ${seats} 位` : ""}
                    </small>
                  </span>
                  <span className={`su-left ${full ? "full" : ""}`}>
                    {off ? (full ? "額滿" : `只剩 ${c.left} 位`) : full ? "額滿・可候補" : c.left <= 3 ? `剩 ${c.left} 位` : "名額充足"}
                    {wait && !full && <em>名額不足會候補</em>}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend>3　參加者</legend>
        {seats === 0 && <p className="hint">先在上面選方案與份數，這裡會出現對應人數的欄位。</p>}
        {rows.map((r, i) => (
          <div key={i} className="su-person">
            <p className="su-person-no">第 {i + 1} {unitLabel}</p>
            <div className="grid cols-2">
              <div className="field">
                <label htmlFor={`pname-${i}`}>{who === "kids" || who === "family" ? "孩子姓名 *" : "姓名 *"}</label>
                <input id={`pname-${i}`} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} required maxLength={40} />
                <small className="hint">會用來做桌牌，公開照片時不寫全名。</small>
              </div>
              {who !== "adult" && (
                <div className="field">
                  <label htmlFor={`pgrade-${i}`}>{who === "any" ? "成人／孩子年級 *" : "年級 *"}</label>
                  <select id={`pgrade-${i}`} value={r.grade} onChange={(e) => setRow(i, { grade: e.target.value })} required>
                    <option value="" disabled>請選擇</option>
                    {who === "any" && <option value="adult">成人</option>}
                    {grades.map((g) => (
                      <option key={g.value} value={g.value}>{g.label}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {!r.showCare ? (
              <button type="button" className="su-link" onClick={() => setRow(i, { showCare: true })}>＋ 需要老師留意的地方</button>
            ) : (
              <div className="field">
                <label htmlFor={`pcare-${i}`}>需要老師留意的地方</label>
                <input id={`pcare-${i}`} value={r.care} onChange={(e) => setRow(i, { care: e.target.value })} maxLength={300} placeholder="例：花生過敏、容易緊張" />
                {r.care.trim() && (
                  <label className="check">
                    <input type="checkbox" checked={r.careConsent} onChange={(e) => setRow(i, { careConsent: e.target.checked })} required />
                    <span>同意玩學院記錄上述注意事項，只提供給授課老師照顧參加者使用。*</span>
                  </label>
                )}
              </div>
            )}
          </div>
        ))}
      </fieldset>

      <fieldset>
        <legend>4　聯絡方式</legend>
        <div className="grid cols-2">
          <div className="field">
            <label htmlFor="phone">手機 *</label>
            <input id="phone" name="phone" required maxLength={20} inputMode="tel" autoComplete="tel" />
          </div>
          <div className="field">
            <label htmlFor="email">Email *</label>
            <input id="email" name="email" type="email" required maxLength={120} autoComplete="email" />
            <small className="hint">報名確認與上課提醒會寄到這裡。</small>
          </div>
          <div className="field">
            <label htmlFor="socialName">私訊粉專／IG 用的名字 *</label>
            <input id="socialName" name="socialName" required maxLength={60} />
            <small className="hint">我們會用私訊和您確認匯款、傳上課提醒。</small>
          </div>
        </div>
        {questions.map((q) => (
          <div className="field" key={q.key}>
            <label htmlFor={`q_${q.key}`}>{q.label}{q.required ? " *" : ""}</label>
            {q.type === "choice" ? (
              <select id={`q_${q.key}`} name={`q_${q.key}`} required={q.required} defaultValue="">
                <option value="">請選擇</option>
                {(q.options ?? []).map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input id={`q_${q.key}`} name={`q_${q.key}`} required={q.required} maxLength={300} />
            )}
          </div>
        ))}
        <div className="field">
          <label htmlFor="message">想告訴老師的話（選填）</label>
          <textarea id="message" name="message" rows={2} maxLength={1000} />
        </div>
      </fieldset>

      <fieldset>
        <legend>5　須知與同意</legend>
        <details className="notice-box su-refund" open>
          <summary>取消與更改辦法（重要須知）</summary>
          <p className="su-pre">{refundText}</p>
        </details>
        <label className="check">
          <input type="checkbox" name="refundAck" required />
          <span>我已閱讀並同意取消與更改辦法 *</span>
        </label>
        <details className="notice-box">
          <summary>個人資料蒐集告知事項（請展開閱讀）</summary>
          <dl>
            {ACTIVITY_CONSENT_NOTICE.map((n) => (
              <div key={n.title}>
                <dt>{n.title}</dt>
                <dd>{n.body}</dd>
              </div>
            ))}
          </dl>
          <p>完整內容請見 <a href="/privacy" target="_blank">隱私權政策</a>。</p>
        </details>
        <label className="check">
          <input type="checkbox" name="consent" required />
          <span>我已閱讀並同意個資告知事項 *</span>
        </label>
        <label className="check">
          <input type="checkbox" name="photoOk" defaultChecked />
          <span>活動照片可以分享在玩學院官網與粉專（不寫全名；不同意請取消勾選）</span>
        </label>
        <label className="check">
          <input type="checkbox" name="marketing" />
          <span>我願意收到玩學院後續的工作坊與課程資訊（選填）</span>
        </label>
      </fieldset>

      <input className="honeypot" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />

      <div className="su-promo">
        {!promoOpen && !promo ? (
          <button type="button" className="su-link" onClick={() => setPromoOpen(true)}>＋ 有朋友介紹的優惠碼？</button>
        ) : promo ? (
          <p className="su-promo-on" role="status">
            <span>
              <strong>✓ 已套用優惠碼 {promo.code}</strong>
              {mainPromo > 0 && <small>這個{extraCamps.length > 0 ? "梯次" : "活動"}每位折 ${money(promoOf(runId))}</small>}
              {promoIdle && (
                <small>
                  {Object.values(promo.amounts).some((n) => n > 0)
                    ? "這組優惠碼不能和早鳥價或多梯優惠一起用，這次以目前的優惠為準，我們仍會記下是朋友介紹的。"
                    : "這個活動沒有朋友介紹折扣，我們仍會記下是朋友介紹的。"}
                </small>
              )}
            </span>
            <button type="button" className="su-link" onClick={() => { setPromo(null); setPromoInput(""); setPromoMsg(""); }}>清除</button>
          </p>
        ) : (
          <div className="field">
            <label htmlFor="promoCode">朋友介紹的優惠碼（選填）</label>
            <div className="su-promo-row">
              <input
                id="promoCode"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void applyPromo(promoInput);
                  }
                }}
                maxLength={20}
                autoComplete="off"
                autoCapitalize="characters"
                placeholder="例：AMING"
              />
              <button type="button" className="btn" onClick={() => void applyPromo(promoInput)} disabled={promoBusy}>{promoBusy ? "檢查中…" : "套用"}</button>
            </div>
            {promoMsg && <small className="su-promo-err" role="alert">{promoMsg}</small>}
          </div>
        )}
      </div>

      <div className="su-total">
        <span>
          應繳金額
          {payMode === "after_confirm" && !slot?.confirmed && <small>確定開課後才需要匯款</small>}
          {willWait && <small>這個場次名額不足，送出後會登記為候補</small>}
          {alsoCamps.length > 0 && <small>共 {alsoCamps.length + 1} 個梯次，每一梯各有一個報名編號</small>}
          {saved > 0 && <small className="su-saved">多梯優惠已折 ${money(saved)}</small>}
          {promoSaved > 0 && <small className="su-saved">朋友介紹優惠已折 ${money(promoSaved)}</small>}
        </span>
        <strong>${money(total)}</strong>
      </div>
      {/* 送出後會發生什麼：先講清楚，家長比較敢按送出（2026-12-10） */}
      <p className="hint su-next">
        {payMode === "after_confirm" && !slot?.confirmed
          ? "送出後會先保留名額，確定開課後我們會私訊通知您匯款。"
          : "送出後畫面會顯示匯款帳號，匯款後回填帳號末五碼就完成報名；上課前我們會私訊提醒您。"}
      </p>
      {error && <p className="notice err" role="alert">{error}</p>}
      <button
        type="submit"
        className="btn primary su-submit"
        disabled={sending}
        onClick={() => steps.pressSubmit([...(slotId ? [] : ["slot"]), ...(seats === 0 ? ["plan"] : [])])}
      >
        {sending ? "送出中…" : willWait ? "登記候補" : "送出報名"}
      </button>
    </form>
  );
}

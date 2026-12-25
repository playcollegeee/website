import Link from "next/link";
import CopyButton from "@/components/CopyButton";
import { requireStaff } from "@/lib/staff";
import { fmtDate } from "@/lib/admin";
import { money } from "@/lib/events";
import { fmtMd } from "@/lib/campTypes";
import ActBtn from "../ActBtn";
import { closeFollowup, markContacted, reopenFollowup, saveFollowNote } from "./actions";
import { loadFollowups, type FollowCard, type FollowGroup } from "./data";

export const metadata = { title: "追蹤名單" };

// 後台：今天該聯絡誰（還沒付款的報名、上過活動還沒有下一步的家庭）
export default async function FollowupsPage() {
  await requireStaff(true);
  const { pay, after, ready } = await loadFollowups();
  const due = pay.due.length + after.due.length;
  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head"><h1>追蹤名單（今天該聯絡 {due} 個家庭）</h1></div>
      <p className="hint">
        按「複製私訊」貼到 LINE、FB 或 IG 傳給家長，再按「已聯絡」，到了設定的那天會再出現。系統不會自動傳訊息給家長。
      </p>
      {!ready && <p className="notice err">資料庫還沒更新（0041），名單可以看，但還不能記錄聯絡進度。</p>}
      <Group title="還沒付款" hint="已經可以匯款、但還沒回填末五碼的報名。家長付款或取消後會自動消失。" g={pay} waits={[2, 5]} ready={ready} empty="目前沒有等付款的報名 👍" />
      <Group title="上過活動，還沒有下一步" hint="90 天內上完體驗課、工作坊或營隊，而且沒有報名其他活動的家庭。" g={after} waits={[7, 30]} ready={ready} empty="目前沒有需要關心的家庭。活動結束隔天會出現在這裡。" />
    </>
  );
}

function Group({ title, hint, g, waits, ready, empty }: { title: string; hint: string; g: FollowGroup; waits: number[]; ready: boolean; empty: string }) {
  return (
    <div>
      <h2 className="ph-h">{title}（{g.due.length}）</h2>
      <p className="hint">{hint}</p>
      {g.due.length === 0 && <p className="adm-empty">{g.later.length ? "今天沒有要聯絡的，都已安排之後提醒。" : empty}</p>}
      <div className="ev-queue">{g.due.map((c) => <Card key={c.key} c={c} waits={waits} ready={ready} />)}</div>
      {g.later.length > 0 && (
        <details className="ev-details">
          <summary>之後再提醒（{g.later.length}）</summary>
          <div className="ev-queue">{g.later.map((c) => <Card key={c.key} c={c} waits={waits} ready={ready} later />)}</div>
        </details>
      )}
      {g.closed.length > 0 && (
        <details className="ev-details">
          <summary>不用追（{g.closed.length}）</summary>
          <ul className="fu-closed">
            {g.closed.map((c) => (
              <li key={c.key}>
                {c.name}・{c.lines.map((l) => l.title).join("、")}
                <ActBtn run={reopenFollowup.bind(null, c.ids, c.kind)} label="放回名單" className="adm-link" />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Card({ c, waits, ready, later }: { c: FollowCard; waits: number[]; ready: boolean; later?: boolean }) {
  const pay = c.kind === "pay";
  return (
    <article className="adm-panel ev-q">
      <div className="ev-q-head">
        <strong>{c.name}</strong>
        <span>私訊名：{c.social || "（未填）"}</span>
        <a href={`tel:${c.phone}`} className="hint">{c.phone}</a>
        {c.familyId && <Link href={`/admin/contacts/${c.familyId}`} className="hint">家庭資料</Link>}
        {c.earlyUntil && <span className="tag tag-red">早鳥 {fmtMd(c.earlyUntil)}截止</span>}
        <span className="tag tag-yellow">{pay ? (c.days === 0 ? "今天報名" : `等了 ${c.days} 天`) : c.days === 0 ? "今天上完" : `上完 ${c.days} 天`}</span>
        {!pay && <span className={`tag ${c.marketing ? "tag-green" : "tag-gray"}`}>{c.marketing ? "同意收課程資訊" : "沒勾選收課程資訊：只關心，不推課"}</span>}
      </div>
      <ul className="fu-lines">
        {c.lines.map((l) => (
          <li key={l.id}>
            <Link href={`/admin/events/runs/${l.runId}`}>{l.title}</Link>
            <span className="hint">{[l.when, l.people].filter(Boolean).join("・")}</span>
            {pay && <strong>${money(l.amount)}</strong>}
            {pay && l.price.includes("折") && <span className="hint">{l.price}</span>}
          </li>
        ))}
        {pay && c.lines.length > 1 && <li><strong>合計 ${money(c.total)}</strong>{c.saved && <span className="hint">{c.saved}</span>}</li>}
      </ul>
      {(c.contactCount > 0 || later) && (
        <p className="hint">
          {c.contactCount > 0 ? `聯絡過 ${c.contactCount} 次${c.contactedAt ? `，最近 ${fmtDate(c.contactedAt)}` : ""}。` : ""}
          {later && c.nextOn ? `${fmtMd(c.nextOn)} 再提醒。` : ""}
        </p>
      )}
      <details className="ev-details fu-msg">
        <summary>看私訊內容</summary>
        <pre className="ev-msg">{c.text}</pre>
      </details>
      <div className="adm-btns">
        <CopyButton text={c.text} label="📋 複製私訊" className="btn btn-sm primary" />
        {ready && waits.map((d) => <ActBtn key={d} run={markContacted.bind(null, c.ids, c.kind, d)} label={`已聯絡，${d} 天後再提醒`} />)}
        {ready && <ActBtn run={closeFollowup.bind(null, c.ids, c.kind)} label="不用追" ask={pay ? "不再提醒？報名本身不會取消。" : "不再提醒這個家庭？"} className="adm-link" />}
      </div>
      {ready && (
        <form action={saveFollowNote.bind(null, c.ids, c.kind)} className="fu-note">
          <input name="note" defaultValue={c.note ?? ""} maxLength={300} placeholder="備註（例：家長說週五會匯款）" aria-label="備註" />
          <button type="submit" className="btn btn-sm">儲存備註</button>
        </form>
      )}
    </article>
  );
}

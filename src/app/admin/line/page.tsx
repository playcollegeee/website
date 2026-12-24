import Link from "next/link";
import { fmtDateTime } from "@/lib/admin";
import { siteUrl } from "@/lib/events";
import { getQuota, getWebhook, KEEP_DAYS, lineConfigured, messageText, type LineContact, type LineDraft, type LineMessage } from "@/lib/line";
import { requireLineHandler } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";
import { dismiss } from "./actions";
import AutoRefresh from "../AutoRefresh";
import ConnectButton from "./ConnectButton";
import DraftCard from "./DraftCard";

export const metadata = { title: "LINE 家長訊息" };
export const dynamic = "force-dynamic";

type Teacher = { id: string; name: string; nickname: string | null };
const DONE_LABEL: Record<string, { text: string; tag: string }> = {
  copied: { text: "已複製到 LINE 回覆", tag: "tag-green" },
  sent: { text: "已從後台送出", tag: "tag-blue" },
  dismissed: { text: "不用回覆", tag: "tag-gray" },
};

// 後台：官方 LINE 家長訊息（管理員、行政；2026-12-23，migration 0040）
// 家長傳訊息 → AI 擬草稿 → 這裡確認、修改 → 複製到 LINE App 貼上（預設，不算則數）或直接送出（算 1 則）
export default async function LinePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const staff = await requireLineHandler();
  const tab = (await searchParams).tab === "done" ? "done" : "open";

  const drafts = await sbGet<LineDraft[]>(
    tab === "open"
      ? "line_drafts?status=in.(drafting,pending,failed)&select=*&order=updated_at.desc&limit=100"
      : "line_drafts?status=in.(copied,sent,dismissed)&select=*&order=handled_at.desc&limit=60",
  ).catch(() => null);
  if (!drafts) {
    return (
      <>
        <div className="adm-head"><h1>LINE 家長訊息</h1></div>
        <p className="adm-warn">LINE 家長訊息的資料庫還沒建立（migration 0040），請執行後再試。</p>
      </>
    );
  }
  const openCount = tab === "open" ? drafts.length : (await sbGet<{ id: string }[]>("line_drafts?status=in.(drafting,pending,failed)&select=id").catch(() => [])).length;

  const ids = [...new Set(drafts.map((d) => d.contact_id))];
  const [contacts, msgs, teachers, quota, hook] = await Promise.all([
    ids.length ? sbGet<LineContact[]>(`line_contacts?id=in.(${ids.join(",")})&select=*`) : Promise.resolve([]),
    ids.length
      ? sbGet<LineMessage[]>(`line_messages?contact_id=in.(${ids.join(",")})&created_at=gte.${new Date(Date.now() - 14 * 86400000).toISOString()}&select=*&order=created_at.desc&limit=600`)
      : Promise.resolve([]),
    sbGet<Teacher[]>("teachers?select=id,name,nickname"),
    lineConfigured() ? getQuota() : Promise.resolve(null),
    staff.is_admin && lineConfigured() ? getWebhook() : Promise.resolve(null),
  ]);
  const cmap = new Map(contacts.map((c) => [c.id, c]));
  const who = new Map(teachers.map((t) => [t.id, t.nickname ?? t.name]));
  const remaining = quota?.limit != null ? Math.max(0, quota.limit - quota.used) : null;
  const expectUrl = `${siteUrl()}/api/line/webhook`;
  const hookOk = !!hook && hook.active && hook.endpoint === expectUrl;

  return (
    <>
      <div className="adm-head">
        <h1>LINE 家長訊息</h1>
      </div>
      {/* 頁面開著時每 15 秒檢查新訊息、切回來馬上檢查；切走就暫停（使用者 2026-12-24 同意） */}
      <AutoRefresh src="/admin/line/stamp" every={15000} pauseHidden holdWhileTyping />
      <p className="hint">
        家長傳到官方 LINE 的訊息，AI 會依常見問題先擬好回覆草稿，<b>一定要老師確認後才會送出</b>。打關鍵字（例如「冬令營」）的訊息由 LINE 自動回應處理，不會出現在這裡。訊息保存 {KEEP_DAYS} 天後自動刪除。
      </p>

      {!lineConfigured() && (
        <section className="adm-panel adm-setup">
          <h2>還沒連上官方 LINE</h2>
          <ol className="adm-steps">
            <li>到 <a href="https://manager.line.biz" target="_blank" rel="noreferrer">LINE 官方帳號後台</a> → 設定 → Messaging API → 啟用（服務提供者取名「玩學院 Play Collegeee」）。</li>
            <li>到 <a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer">LINE Developers</a> 打開這個頻道：「Basic settings」抄 Channel secret；「Messaging API」最下面發行 Channel access token。</li>
            <li>貼到 <a href="https://vercel.com/playcollegeee/website/settings/environment-variables" target="_blank" rel="noreferrer">Vercel 環境變數</a>：<code>LINE_CHANNEL_SECRET</code>、<code>LINE_CHANNEL_ACCESS_TOKEN</code>（Production），再重新部署。</li>
            <li>回到這頁按「連接 Webhook」。</li>
          </ol>
        </section>
      )}

      {lineConfigured() && (
        <section className="adm-panel line-status">
          <p>
            {quota ? (
              <>
                本月 LINE 已用 <b>{quota.used}</b>{quota.limit != null ? <> ／ {quota.limit} 則（剩 <b>{remaining}</b> 則；群發也算在內）</> : " 則"}。「複製到 LINE 貼上」不算則數。
              </>
            ) : (
              "讀不到本月則數（LINE 金鑰可能有誤）。"
            )}
          </p>
          {staff.is_admin && (
            <p>
              Webhook：{hookOk ? <span className="tag tag-green">已連接</span> : <span className="tag tag-red">還沒連接</span>}{" "}
              <ConnectButton label={hookOk ? "重新測試" : "連接 Webhook"} />
            </p>
          )}
        </section>
      )}

      <nav className="exp-tabs" aria-label="草稿狀態">
        <Link href="/admin/line" className={tab === "open" ? "on" : ""} aria-current={tab === "open" ? "page" : undefined}>
          待回覆{openCount ? <span className="exp-count">{openCount}</span> : null}
        </Link>
        <Link href="/admin/line?tab=done" className={tab === "done" ? "on" : ""} aria-current={tab === "done" ? "page" : undefined}>
          已處理
        </Link>
      </nav>

      {drafts.length === 0 && <p className="adm-empty">{tab === "open" ? "目前沒有要回覆的家長訊息 🎉" : "還沒有處理過的訊息。"}</p>}

      <div className="line-list">
        {drafts.map((d) => {
          const c = cmap.get(d.contact_id);
          const name = c?.display_name || "（沒有暱稱的家長）";
          const convo = msgs.filter((m) => m.contact_id === d.contact_id).slice(0, 8).reverse();
          return (
            <article key={d.id} className="adm-panel line-card">
              <header className="line-card-head">
                <b>{name}</b>
                {d.topic && <span className="tag tag-yellow">{d.topic}</span>}
                {d.needs_teacher && <span className="tag tag-red">要老師確認</span>}
                {c && !c.following && <span className="tag tag-gray">已封鎖官方帳號</span>}
                {DONE_LABEL[d.status] && <span className={`tag ${DONE_LABEL[d.status].tag}`}>{DONE_LABEL[d.status].text}</span>}
                <span className="hint">{fmtDateTime(d.last_in_at ?? d.created_at)}</span>
              </header>

              <ol className="line-convo" aria-label="最近的對話">
                {convo.map((m) => (
                  <li key={m.id} className={m.direction === "in" ? "in" : "out"}>
                    <span className="line-bubble">{messageText(m)}</span>
                    <span className="line-meta">
                      {m.direction === "in" ? "家長" : `${m.sent_by ? (who.get(m.sent_by) ?? "老師") : "老師"}${m.sent_via === "push" ? "・後台送出" : m.sent_via === "copy" ? "・LINE 貼上" : ""}`}
                      {m.keyword ? "・關鍵字自動回應" : ""}・{fmtDateTime(m.created_at)}
                    </span>
                  </li>
                ))}
              </ol>

              {tab === "open" ? (
                <>
                  {d.status === "drafting" && <p className="hint">AI 擬稿中，請稍候重新整理…</p>}
                  {d.status === "failed" && <p className="notice err">AI 沒擬成功：{d.error ?? "原因不明"}。可以按「重新擬稿」或自己寫。</p>}
                  {d.teacher_note && <p className="line-note">💡 給老師：{d.teacher_note}</p>}
                  {d.status !== "drafting" && (
                    <DraftCard key={d.updated_at} id={d.id} name={name} draft={d.draft ?? ""} canPush={!!c?.following && lineConfigured()} remaining={remaining} />
                  )}
                  <form action={dismiss} className="line-dismiss">
                    <input type="hidden" name="id" value={d.id} />
                    <button type="submit" className="adm-link">不用回覆（已在 LINE 回過、或只是道謝）</button>
                  </form>
                </>
              ) : (
                d.handled_by && <p className="hint">{who.get(d.handled_by) ?? "老師"}・{d.handled_at ? fmtDateTime(d.handled_at) : ""}</p>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}

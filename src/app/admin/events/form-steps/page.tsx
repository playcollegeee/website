import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { sbGet, sbRpc } from "@/lib/supabase";
import { runTitle, type Run, type Theme } from "@/lib/events";
import { MISSING_LABEL, SIGNUP_STEPS, SOURCE_LABEL, type SignupSource } from "@/lib/signupSteps";

export const metadata = { title: "報名表分析" };

type Stat = { run_id: string; source: SignupSource; device: "mobile" | "desktop"; step: number; n: number };
type Miss = { run_id: string; field: string; n: number };
const PERIODS = [7, 30, 90];
const MIN_N = 30; // 少於這個次數先不下結論

// 後台：家長填報名表填到哪一步離開（匿名統計）
export default async function FormStepsPage({ searchParams }: { searchParams: Promise<{ days?: string; run?: string }> }) {
  await requireStaff(true);
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const p_since = new Date(Date.now() - days * 86400_000).toISOString();
  let stats: Stat[] = [];
  let misses: Miss[] = [];
  let ready = true;
  try {
    [stats, misses] = await Promise.all([sbRpc<Stat[]>("signup_step_stats", { p_since }), sbRpc<Miss[]>("signup_missing_stats", { p_since })]);
  } catch {
    ready = false;
  }
  const ids = [...new Set(stats.map((s) => s.run_id))];
  const [runs, themes] = ids.length
    ? await Promise.all([sbGet<Run[]>(`activity_runs?id=in.(${ids.join(",")})&select=*`), sbGet<Theme[]>("activity_themes?select=*")])
    : [[], []];
  const titleOf = (r: Run) => {
    const t = themes.find((x) => x.id === r.theme_id);
    return t ? runTitle(r, t) : r.title ?? "活動";
  };
  const run = ids.includes(sp.run ?? "") ? sp.run! : "";
  const mine = stats.filter((s) => !run || s.run_id === run);
  const reach = (list: Stat[], step: number) => list.filter((s) => s.step >= step).reduce((n, s) => n + s.n, 0);
  const total = reach(mine, 1);
  const rows = SIGNUP_STEPS.map((s, i) => {
    const n = reach(mine, s.step);
    const prev = i ? reach(mine, SIGNUP_STEPS[i - 1].step) : n;
    return { ...s, n, lost: prev - n };
  });
  const worst = rows.slice(1).reduce((a, b) => (b.lost > a.lost ? b : a));
  const worstFrom = rows[rows.indexOf(worst) - 1];
  const missing = Object.entries(MISSING_LABEL)
    .map(([k, label]) => ({ k, label, n: misses.filter((m) => m.field === k && (!run || m.run_id === run)).reduce((n, m) => n + m.n, 0) }))
    .filter((m) => m.n > 0)
    .sort((a, b) => b.n - a.n);
  const split = [
    ...(Object.keys(SOURCE_LABEL) as SignupSource[]).map((k) => ({ label: SOURCE_LABEL[k] as string, list: mine.filter((s) => s.source === k) })),
    { label: "手機", list: mine.filter((s) => s.device === "mobile") },
    { label: "電腦", list: mine.filter((s) => s.device === "desktop") },
  ].filter((x) => x.list.length > 0);
  const href = (d: number, r: string) => `/admin/events/form-steps?days=${d}${r ? `&run=${r}` : ""}`;

  return (
    <>
      <p className="hint"><Link href="/admin/events">← 活動報名</Link></p>
      <div className="adm-head">
        <h1>報名表分析</h1>
        <div className="adm-actions">
          {PERIODS.map((d) => <Link key={d} className={`btn btn-sm ${d === days ? "primary" : ""}`} href={href(d, run)}>近 {d} 天</Link>)}
        </div>
      </div>
      <p className="hint">
        看家長填到哪一步離開。這是匿名統計，不記錄填寫內容；同一位家長重新打開會再算一次，老師登入後台時自己看報名頁不會算進來。
      </p>
      {!ready && <p className="notice err">資料庫還沒更新（0041），還沒有統計資料。</p>}
      {ready && total === 0 && <p className="adm-empty">這段期間還沒有資料，有家長打開報名頁後就會出現。</p>}
      {total > 0 && (
        <>
          {ids.length > 1 && (
            <div className="fs-runs">
              <Link className={`btn btn-sm ${run ? "" : "primary"}`} href={href(days, "")}>全部活動</Link>
              {runs.map((r) => <Link key={r.id} className={`btn btn-sm ${run === r.id ? "primary" : ""}`} href={href(days, r.id)}>{titleOf(r)}</Link>)}
            </div>
          )}
          <p className="notice ok">
            {total < MIN_N
              ? `目前只有 ${total} 次，資料還太少，先不要下結論。`
              : `掉最多的地方：「${worstFrom.label}」到「${worst.label}」，少了 ${worst.lost} 次（${pct(worst.lost, worstFrom.n)}）。`}
          </p>
          <div className="adm-panel">
            <h2>每一步剩下多少</h2>
            <ol className="fs-steps">
              {rows.map((r) => (
                <li key={r.step} className={total >= MIN_N && r === worst ? "worst" : ""}>
                  <span className="fs-label">{r.label}</span>
                  <span className="fs-track" aria-hidden="true"><span style={{ width: `${(r.n / total) * 100}%` }} /></span>
                  <strong>{r.n}</strong>
                  <span className="hint">{r.step === 1 ? "" : r.lost > 0 ? `少 ${r.lost}` : "沒有減少"}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="adm-panel">
            <h2>按送出時漏填的欄位</h2>
            {missing.length === 0 ? <p className="adm-empty">還沒有人按送出時漏填。</p> : (
              <table className="adm-table">
                <thead><tr><th>欄位</th><th>漏填次數</th></tr></thead>
                <tbody>{missing.map((m) => <tr key={m.k}><td>{m.label}</td><td>{m.n}</td></tr>)}</tbody>
              </table>
            )}
          </div>
          <div className="adm-panel">
            <h2>從哪裡來、用什麼裝置</h2>
            <div className="adm-scroll">
              <table className="adm-table fs-split">
                <thead><tr><th></th><th>打開報名頁</th><th>開始填</th><th>報名成功</th></tr></thead>
                <tbody>
                  {split.map((x) => {
                    const n = reach(x.list, 1);
                    return <tr key={x.label}><td>{x.label}</td><td>{n}</td><td>{reach(x.list, 3)}<small>{pct(reach(x.list, 3), n)}</small></td><td>{reach(x.list, 8)}<small>{pct(reach(x.list, 8), n)}</small></td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "0%");

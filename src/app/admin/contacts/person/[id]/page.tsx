import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/staff";
import { isUuid, sbGet } from "@/lib/supabase";
import { currentGrade, gradeLabel, stageOf, type Family, type Person } from "@/lib/eventTypes";
import { HISTORY_KIND_LABEL, loadHistory } from "@/lib/learning";
import ActBtn from "../../../events/ActBtn";
import { deleteRecord } from "../../historyActions";
import RecordForm from "./RecordForm";

export const metadata = { title: "學習歷程" };

// 後台：一位孩子（或成人）上過的所有課程：官網報名已收款的活動與營隊＋補登的舊紀錄
export default async function PersonHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff(true);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const person = (await sbGet<Person[]>(`contact_people?id=eq.${id}&select=*`))[0];
  if (!person) notFound();
  const [family, items, siblings] = await Promise.all([
    sbGet<Family[]>(`contact_families?id=eq.${person.family_id}&select=*`).then((r) => r[0]),
    loadHistory(id),
    sbGet<{ id: string; name: string }[]>(`contact_people?family_id=eq.${person.family_id}&id=neq.${id}&select=id,name&order=name`),
  ]);
  const done = items.filter((i) => !i.upcoming);
  const grade = person.kind === "adult" ? null : currentGrade(person);
  const seriesCount = new Map<string, number>();
  for (const i of done) seriesCount.set(i.series ?? "其他", (seriesCount.get(i.series ?? "其他") ?? 0) + 1);
  const first = done.at(-1)?.date;
  const last = done[0]?.date;
  const categories = [...new Set(items.map((i) => i.series).filter((s): s is string => !!s))];

  return (
    <>
      <p className="hint">
        <Link href="/admin/contacts">← 活動名單</Link>
        {family && <>　・　<Link href={`/admin/contacts/${family.id}`}>{family.name} 的家庭</Link></>}
        {siblings.map((s) => <span key={s.id}>　・　<Link href={`/admin/contacts/person/${s.id}`}>{s.name} 的學習歷程</Link></span>)}
      </p>
      <div className="adm-head">
        <h1>
          {person.name} 的學習歷程
          <small>{person.kind === "adult" ? "成人" : [stageOf(grade), gradeLabel(grade)].filter(Boolean).join("・") || "年級未填"}</small>
        </h1>
      </div>

      <div className="lh-sum">
        <div className="lh-stat"><b>{done.length}</b><span>上過的課程</span></div>
        <div className="lh-stat"><b>{first ? first.slice(0, 7).replace("-", "/") : "—"}</b><span>第一次來</span></div>
        <div className="lh-stat"><b>{last ? last.replace(/-/g, "/") : "—"}</b><span>最近一次</span></div>
        {items.length > done.length && <div className="lh-stat"><b>{items.length - done.length}</b><span>即將上課</span></div>}
      </div>
      {seriesCount.size > 0 && (
        <p className="lh-series">
          {[...seriesCount].sort((a, b) => b[1] - a[1]).map(([s, n]) => <span key={s} className="tag tag-yellow">{s} × {n}</span>)}
        </p>
      )}

      <div className="adm-scroll">
        <table className="adm-table lh-table">
          <thead><tr><th>日期</th><th>課程</th><th>系列</th><th>來源</th><th></th></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={5} className="adm-empty">還沒有紀錄。以前上過的課可以用下面的「補登一筆」加進來。</td></tr>}
            {items.map((i) => (
              <tr key={i.key} className={i.upcoming ? "lh-upcoming" : undefined}>
                <td>{i.date.replace(/-/g, "/")}{i.upcoming && <div className="hint">即將上課</div>}</td>
                <td>
                  {i.runId ? <Link href={`/admin/events/runs/${i.runId}`}>{i.title}</Link> : i.title}
                  {(i.note || i.lessons) && <div className="hint">{[i.lessons ? `${i.lessons} 堂` : "", i.note ?? ""].filter(Boolean).join("・")}</div>}
                </td>
                <td>{i.series ?? ""}</td>
                <td><span className={`tag tag-${i.kind === "manual" || i.kind === "import" ? "gray" : "green"}`}>{HISTORY_KIND_LABEL[i.kind]}</span></td>
                <td>{i.recordId && <ActBtn run={deleteRecord.bind(null, i.recordId, id)} label="刪除" className="adm-link danger" ask="刪除這筆補登紀錄？" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">官網報名只算「已確認收款」的活動與冬夏令營；系統上線前的課請補登，或到活動名單用「匯入舊紀錄」整批貼上。</p>

      <RecordForm personId={id} categories={categories} />
    </>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { actorOf, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbDelete, sbFetch, sbGet, sbInsert } from "@/lib/supabase";
import { optStr, str } from "@/lib/admin";
import { schoolYear } from "@/lib/eventTypes";
import { loadRecords } from "@/lib/learning";
import { normPhone, parseDate, rowProblem, type ImportRow } from "@/lib/learningImport";

export type HiResult = { ok: boolean; message: string };

const refresh = (personId?: string, familyId?: string) => {
  revalidatePath("/admin/contacts");
  if (personId) revalidatePath(`/admin/contacts/person/${personId}`);
  if (familyId) revalidatePath(`/admin/contacts/${familyId}`);
};

// 學習歷程頁：補登一筆
export async function addRecord(fd: FormData): Promise<HiResult> {
  const staff = await requireStaff(true);
  const personId = str(fd, "person_id", 40);
  if (!isUuid(personId)) return { ok: false, message: "資料不正確" };
  const takenOn = parseDate(str(fd, "taken_on", 20));
  const title = str(fd, "title", 80);
  if (!takenOn) return { ok: false, message: "請填上課日期" };
  if (!title) return { ok: false, message: "請填課程名稱" };
  const lessonsRaw = str(fd, "lessons", 5);
  const lessons = lessonsRaw ? Number(lessonsRaw) : null;
  if (lessons !== null && (!Number.isInteger(lessons) || lessons < 1 || lessons > 200)) return { ok: false, message: "堂數請填 1～200" };
  const person = (await sbGet<{ id: string; family_id: string }[]>(`contact_people?id=eq.${personId}&select=id,family_id`))[0];
  if (!person) return { ok: false, message: "找不到這個人" };
  try {
    await sbInsert("learning_records", {
      person_id: personId,
      taken_on: takenOn,
      title,
      category: optStr(fd, "category", 40),
      lessons,
      note: optStr(fd, "note", 300),
      source: "manual",
      created_by: staff.id,
    });
  } catch {
    return { ok: false, message: "同一天已經有同名的課程，或資料表還沒建立" };
  }
  await audit(actorOf(staff), "learning.record.add", `contact_people:${personId}`, { title, taken_on: takenOn });
  refresh(personId, person.family_id);
  return { ok: true, message: "已補登" };
}

export async function deleteRecord(id: string, personId: string): Promise<HiResult> {
  const staff = await requireStaff(true);
  if (!isUuid(id) || !isUuid(personId)) return { ok: false, message: "資料不正確" };
  await sbDelete(`learning_records?id=eq.${id}&person_id=eq.${personId}`);
  await audit(actorOf(staff), "learning.record.delete", `learning_records:${id}`);
  refresh(personId);
  return { ok: true, message: "已刪除" };
}

export type PreviewRow = ImportRow & {
  status: "error" | "dup" | "ok";
  problem: string | null;
  family: "existing" | "new";
  person: "existing" | "new";
  familyName: string | null;
};

type Fam = { id: string; phone: string; name: string };
type Ppl = { id: string; family_id: string; name: string; kind: string };

async function match(rows: ImportRow[]) {
  const phones = [...new Set(rows.map((r) => normPhone(r.phone)).filter((p) => p.length >= 8))];
  const fams = phones.length
    ? await sbGet<Fam[]>(`contact_families?phone=in.(${phones.map((p) => `"${encodeURIComponent(p)}"`).join(",")})&select=id,phone,name`)
    : [];
  const famIds = fams.map((f) => f.id);
  const people = famIds.length ? await sbGet<Ppl[]>(`contact_people?family_id=in.(${famIds.join(",")})&select=id,family_id,name,kind`) : [];
  const pIds = people.map((p) => p.id);
  const recs = pIds.length ? await loadRecords(`person_id=in.(${pIds.join(",")})&select=person_id,taken_on,title`) : [];
  return { fams, people, recs };
}

const clean = (rows: ImportRow[]): ImportRow[] =>
  rows.slice(0, 500).map((r, i) => ({
    line: Number(r.line) || i + 1,
    date: parseDate(String(r.date ?? "")),
    child: String(r.child ?? "").trim().slice(0, 40),
    phone: normPhone(String(r.phone ?? "")),
    title: String(r.title ?? "").trim().slice(0, 80),
    category: String(r.category ?? "").trim().slice(0, 40),
    grade: typeof r.grade === "number" && r.grade >= -3 && r.grade <= 12 ? r.grade : null,
    parent: String(r.parent ?? "").trim().slice(0, 40),
  }));

// 整批匯入：apply=false 只預覽（不寫資料）；apply=true 才建家庭、孩子並寫入紀錄
export async function importRecords(input: ImportRow[], apply: boolean): Promise<HiResult & { rows?: PreviewRow[] }> {
  const staff = await requireStaff(true);
  if (!Array.isArray(input) || input.length === 0) return { ok: false, message: "沒有可匯入的資料" };
  if (input.length > 500) return { ok: false, message: "一次最多 500 筆，請分批貼上" };
  const rows = clean(input);
  let m;
  try {
    m = await match(rows);
  } catch {
    return { ok: false, message: "讀取名單失敗，請稍後再試" };
  }
  const seen = new Set<string>();
  const preview: PreviewRow[] = rows.map((r) => {
    const fam = m.fams.find((f) => f.phone === r.phone);
    const person = fam ? m.people.find((p) => p.family_id === fam.id && p.kind === "child" && p.name === r.child) : undefined;
    const problem = rowProblem(r);
    const k = `${r.phone}|${r.child}|${r.date}|${r.title}`;
    const dup = !problem && (seen.has(k) || (!!person && m.recs.some((x) => x.person_id === person.id && x.taken_on === r.date && x.title === r.title)));
    seen.add(k);
    return {
      ...r,
      status: problem ? "error" : dup ? "dup" : "ok",
      problem: problem ?? (dup ? "已經補登過" : null),
      family: fam ? "existing" : "new",
      person: person ? "existing" : "new",
      familyName: fam?.name ?? null,
    };
  });
  const good = preview.filter((r) => r.status === "ok");
  if (!apply) {
    return { ok: true, message: `可以匯入 ${good.length} 筆，略過 ${preview.length - good.length} 筆`, rows: preview };
  }
  if (good.length === 0) return { ok: false, message: "沒有可以匯入的資料", rows: preview };
  // 先確認補登資料表在，避免建了家庭、孩子卻寫不進紀錄
  try {
    await sbGet("learning_records?select=id&limit=1");
  } catch {
    return { ok: false, message: "補登資料表還沒建立（資料庫變更 0042 尚未執行）", rows: preview };
  }

  // 1. 名單裡沒有的家庭（同一支電話只建一次；不勾同意收訊息）
  const famByPhone = new Map(m.fams.map((f) => [f.phone, f.id]));
  for (const r of good) {
    if (famByPhone.has(r.phone)) continue;
    // 不用 upsert：萬一同時有人報名建了同一支電話，不能蓋掉家長自己填的資料
    const f = await sbInsert<{ id: string }>("contact_families", {
      phone: r.phone,
      name: r.parent || `${r.child}爸爸媽媽`,
      marketing: false,
      first_seen: `${r.date}T00:00:00+08:00`,
      last_seen: `${r.date}T00:00:00+08:00`,
    }).catch(async () => (await sbGet<{ id: string }[]>(`contact_families?phone=eq.${encodeURIComponent(r.phone)}&select=id`))[0]);
    if (!f) return { ok: false, message: `第 ${r.line} 行的家庭建立失敗` };
    famByPhone.set(r.phone, f.id);
  }
  // 2. 名單裡沒有的孩子（年級記成上課那一學年的年級）
  const personKey = new Map(m.people.filter((p) => p.kind === "child").map((p) => [`${p.family_id}|${p.name}`, p.id]));
  let newPeople = 0;
  for (const r of good) {
    const famId = famByPhone.get(r.phone)!;
    const key = `${famId}|${r.child}`;
    if (personKey.has(key)) continue;
    const p = await sbInsert<{ id: string }>("contact_people", {
      family_id: famId,
      kind: "child",
      name: r.child,
      grade: r.grade,
      grade_year: r.grade === null ? null : schoolYear(new Date(`${r.date}T12:00:00+08:00`)),
    }).catch(async () => (await sbGet<{ id: string }[]>(`contact_people?family_id=eq.${famId}&kind=eq.child&name=eq.${encodeURIComponent(r.child)}&select=id`))[0]);
    if (!p) return { ok: false, message: `第 ${r.line} 行的孩子建立失敗` };
    personKey.set(key, p.id);
    newPeople++;
  }
  // 3. 寫入紀錄（重複的略過）
  const res = await sbFetch("learning_records?on_conflict=person_id,taken_on,title", {
    method: "POST",
    headers: { Prefer: "return=minimal,resolution=ignore-duplicates" },
    body: JSON.stringify(
      good.map((r) => ({
        person_id: personKey.get(`${famByPhone.get(r.phone)}|${r.child}`),
        taken_on: r.date,
        title: r.title,
        category: r.category || null,
        source: "import",
        created_by: staff.id,
      })),
    ),
  });
  if (!res.ok) return { ok: false, message: "寫入紀錄失敗（補登資料表可能還沒建立），請稍後再試" };
  const newFamilies = famByPhone.size - m.fams.length;
  await audit(actorOf(staff), "learning.import", "learning_records", { records: good.length, families: newFamilies, people: newPeople });
  refresh();
  return { ok: true, message: `已匯入 ${good.length} 筆紀錄（新增 ${newFamilies} 個家庭、${newPeople} 位孩子）` };
}

// 補登舊紀錄：把從 Google 試算表／Excel 複製貼上的表格整理成一筆一筆（瀏覽器與伺服器共用，不碰資料庫）
import { GRADES } from "./eventTypes";

export type ImportRow = {
  line: number; // 原始第幾行（給老師對照）
  date: string; // YYYY-MM-DD，空字串＝沒有
  child: string;
  phone: string; // 只留數字與 +
  title: string;
  category: string;
  grade: number | null;
  parent: string;
};

export type ImportDefaults = { date?: string; title?: string; category?: string };

type Col = "date" | "child" | "phone" | "title" | "category" | "grade" | "parent";

// 表頭關鍵字（Google 表單回覆的欄名通常是完整題目，所以用「包含」比對；先比對比較明確的）
const HEADS: [Col, RegExp][] = [
  ["phone", /電話|手機|聯絡方式/],
  ["grade", /年級|年齡|班別/],
  ["parent", /家長|聯絡人|監護人/],
  ["category", /系列|類別|分類/],
  ["date", /上課日|日期|時間戳記|時間/],
  ["title", /課程|活動|主題|工作坊|營隊/],
  ["child", /孩子|小朋友|學生|學員|參加者|姓名|名字/],
];
// 沒有表頭時的欄位順序
const DEFAULT_ORDER: Col[] = ["date", "child", "phone", "title", "grade", "parent", "category"];

export const normPhone = (v: string) => v.replace(/[^0-9+]/g, "");

// 2025/9/4、2025-09-04、2025年9月4日、Google 的「2025/9/4 下午 3:12:00」都可以；民國年（114/9/4）也換算
export function parseDate(v: string): string {
  const m = v.trim().match(/(\d{2,4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/);
  if (!m) return "";
  let y = Number(m[1]);
  if (y < 1000) y += 1911;
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return "";
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const CN = "一二三四五六七八九";
export function parseGrade(v: string): number | null {
  const s = v.replace(/\s/g, "");
  if (!s) return null;
  const hit = GRADES.find((g) => s.includes(g.label));
  if (hit) return hit.value;
  const m = s.match(/([1-9一二三四五六七八九])年級/);
  if (m) {
    const n = /\d/.test(m[1]) ? Number(m[1]) : CN.indexOf(m[1]) + 1;
    if (/國中|初中/.test(s)) return n + 6;
    if (/高中|高職/.test(s)) return n + 9;
    return n;
  }
  return null;
}

// 一格裡寫了好幾個孩子（例：「小明、小華」）就拆成好幾筆
const splitNames = (v: string) =>
  v
    .split(/[、,，\/／;；&＆]|\s+和\s+|\s+及\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

function splitLine(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  // CSV：處理雙引號包起來的欄位
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseImport(text: string, defaults: ImportDefaults = {}): { rows: ImportRow[]; columns: Partial<Record<Col, string>> } {
  const lines = text.replace(/\r/g, "").split("\n");
  const first = lines.findIndex((l) => l.trim());
  if (first < 0) return { rows: [], columns: {} };
  const head = splitLine(lines[first]);
  const map = new Map<Col, number>();
  const used = new Set<number>();
  for (const [col, re] of HEADS) {
    const i = head.findIndex((h, idx) => !used.has(idx) && re.test(h));
    if (i >= 0) { map.set(col, i); used.add(i); }
  }
  const hasHead = map.has("child") || map.has("phone");
  if (!hasHead) {
    map.clear();
    DEFAULT_ORDER.forEach((c, i) => map.set(c, i));
  }
  const columns: Partial<Record<Col, string>> = {};
  for (const [c, i] of map) columns[c] = hasHead ? head[i] : `第 ${i + 1} 欄`;

  const rows: ImportRow[] = [];
  for (let n = hasHead ? first + 1 : first; n < lines.length; n++) {
    if (!lines[n].trim()) continue;
    const cells = splitLine(lines[n]);
    const get = (c: Col) => (map.has(c) ? (cells[map.get(c)!] ?? "").trim() : "");
    const date = defaults.date ? defaults.date : parseDate(get("date"));
    const title = (defaults.title?.trim() || get("title")).slice(0, 80);
    const category = (defaults.category?.trim() || get("category")).slice(0, 40);
    const names = splitNames(get("child"));
    for (const child of names.length ? names : [""]) {
      rows.push({
        line: n + 1,
        date,
        child: child.slice(0, 40),
        phone: normPhone(get("phone")),
        title,
        category,
        grade: parseGrade(get("grade")),
        parent: get("parent").slice(0, 40),
      });
    }
    if (rows.length > 600) break;
  }
  return { rows, columns };
}

// 檢查一筆是否能匯入；回傳錯誤文字，可以匯入時回 null
export function rowProblem(r: ImportRow): string | null {
  if (!r.child) return "沒有孩子姓名";
  if (r.phone.length < 8) return "電話不完整";
  if (!r.date) return "看不懂日期";
  if (!r.title) return "沒有課程名稱";
  return null;
}

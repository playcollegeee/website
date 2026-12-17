import { NextResponse } from "next/server";
import { actorOf, requireExpenseReviewer } from "@/lib/staff";
import { audit, sbGet } from "@/lib/supabase";
import { STATUS_LABEL, type ExpenseCategory, type ExpenseClaim } from "@/lib/expenses";

// 匯出報帳明細 CSV（Excel 直接開，UTF-8 加 BOM 才不會亂碼）給會計
//   by=payroll：併入這個月薪水的報帳（已付款）
//   by=spent：這個月消費、已核准或已付款的報帳
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const cell = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v);
  // 避免 Excel 把 = + - @ 開頭當成公式
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request) {
  const staff = await requireExpenseReviewer();
  const u = new URL(req.url);
  const m = u.searchParams.get("m") ?? "";
  const by = u.searchParams.get("by") === "spent" ? "spent" : "payroll";
  if (!MONTH.test(m)) return new NextResponse("月份不正確", { status: 400 });
  const [y, mm] = m.split("-").map(Number);
  const next = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  const filter =
    by === "payroll"
      ? `status=eq.paid&payroll_month=eq.${m}`
      : `status=in.(approved,paid)&spent_on=gte.${m}-01&spent_on=lt.${next}-01`;
  const [claims, cats, teachers] = await Promise.all([
    sbGet<ExpenseClaim[]>(`expense_claims?${filter}&select=*&order=spent_on,created_at&limit=5000`),
    sbGet<ExpenseCategory[]>("expense_categories?select=*"),
    sbGet<{ id: string; name: string }[]>("teachers?select=id,name"),
  ]);
  const cat = new Map(cats.map((c) => [c.id, c.name]));
  const who = new Map(teachers.map((t) => [t.id, t.name]));
  const head = ["消費日期", "老師", "店家", "分類", "用途", "金額", "發票號碼", "買方統編", "紙本正本", "狀態", "併入薪資月份", "備註"];
  const rows = claims.map((c) => [
    c.spent_on, who.get(c.teacher_id) ?? "", c.vendor, c.category_id ? cat.get(c.category_id) ?? "" : "", c.purpose, c.amount,
    c.invoice_no, c.buyer_tax_id, c.has_paper ? (c.paper_received_at ? "已收" : "未收") : "無", STATUS_LABEL[c.status], c.payroll_month, c.note,
  ]);
  const sum = claims.reduce((n, c) => n + c.amount, 0);
  rows.push(["合計", "", "", "", `${claims.length} 筆`, sum, "", "", "", "", "", ""]);
  const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  await audit(actorOf(staff), "expense.export", "expense_claims", { month: m, by, count: claims.length });
  const name = `玩學院報帳_${m}_${by === "payroll" ? "薪資併付" : "消費月份"}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="expenses-${m}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}

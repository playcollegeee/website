"use server";

import { notifyTeachers, type PushMessage } from "@/lib/push";
import { revalidatePath } from "next/cache";
import { actorOf, canReviewExpenses, requireExpenseReviewer, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert, sbPatch, sbRemoveFile, sbUpload } from "@/lib/supabase";
import { str } from "@/lib/admin";
import {
  INVOICE_RE, monthLabel, normInvoice, ntd, RECEIPT_BUCKET, RECEIPT_MAX_BYTES, RECEIPT_MIME, TAX_ID_RE,
  type ExpenseClaim,
} from "@/lib/expenses";

// 老師報帳（2026-12-17，migration 0037）
// 老師：新增、修改（待審核或退回時）、撤回；管理員或行政：核准、退回、標記已付款（併入當月薪水）、確認收到正本
export type ExpenseResult = { ok: boolean; message: string; warn?: string };
const NG = (message: string): ExpenseResult => ({ ok: false, message });
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function revalidate() {
  revalidatePath("/admin/expenses");
  revalidatePath("/admin/expenses/review");
}

async function logEvent(claimId: string, actorId: string, action: string, note?: string | null) {
  await sbInsert("expense_claim_events", { claim_id: claimId, actor_id: actorId, action, note: note || null }).catch(() => undefined);
}

// 手機推播給所有能審核的人（在職的管理員與行政）；送出的人自己不通知
async function notifyReviewers(exceptId: string, msg: PushMessage) {
  const rows = await sbGet<{ id: string }[]>("teachers?active=eq.true&or=(is_admin.eq.true,is_office.eq.true)&select=id").catch(() => []);
  const ids = rows.map((r) => r.id).filter((id) => id !== exceptId);
  if (ids.length) notifyTeachers(ids, msg);
}

async function getClaim(id: string): Promise<ExpenseClaim | null> {
  if (!isUuid(id)) return null;
  const rows = await sbGet<ExpenseClaim[]>(`expense_claims?id=eq.${id}&select=*`);
  return rows[0] ?? null;
}

// 新增或修改一筆報帳（id 空白＝新增）。收據檔案欄位 receipt：新增時必填，修改時不選＝沿用原本的
export async function saveClaim(fd: FormData): Promise<ExpenseResult> {
  const staff = await requireStaff();
  const id = str(fd, "id", 40);
  const spentOn = str(fd, "spent_on", 10);
  const amount = Math.round(Number(str(fd, "amount", 10).replace(/[,\s]/g, "")));
  const vendor = str(fd, "vendor", 80);
  const categoryId = str(fd, "category_id", 40);
  const purpose = str(fd, "purpose", 300);
  const invoice = normInvoice(str(fd, "invoice_no", 20));
  const taxId = str(fd, "buyer_tax_id", 10).replace(/\s/g, "");
  const note = str(fd, "note", 500);
  const file = fd.get("receipt");
  const hasFile = file instanceof File && file.size > 0;

  if (!DATE.test(spentOn)) return NG("請填消費日期");
  if (spentOn > new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)) return NG("消費日期不能是未來的日子");
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return NG("金額要是 1 以上的整數（新台幣元）");
  if (!vendor) return NG("請填店家");
  if (!purpose) return NG("請寫用途（買了什麼、用在哪個班或活動）");
  if (categoryId && !isUuid(categoryId)) return NG("分類不正確");
  if (invoice && !INVOICE_RE.test(invoice)) return NG("發票號碼格式是 2 個英文字母＋8 碼數字，例如 AB12345678；收據沒有號碼請留白");
  if (taxId && !TAX_ID_RE.test(taxId)) return NG("統編是 8 碼數字；沒有打統編請留白");
  if (hasFile) {
    if (file.size > RECEIPT_MAX_BYTES) return NG("收據檔案太大（上限 4 MB），請改拍照或截圖");
    if (!RECEIPT_MIME.includes(file.type)) return NG("收據請用照片（JPG、PNG）或 PDF");
  }

  let old: ExpenseClaim | null = null;
  if (id) {
    old = await getClaim(id);
    if (!old || old.teacher_id !== staff.id) return NG("找不到這筆報帳");
    if (old.status !== "submitted" && old.status !== "returned") return NG("已審核的報帳不能再修改，有問題請找管理員或行政");
  } else if (!hasFile) {
    return NG("請附上收據照片或 PDF");
  }

  const row = {
    spent_on: spentOn,
    amount,
    vendor,
    category_id: categoryId || null,
    purpose,
    invoice_no: invoice || null,
    buyer_tax_id: taxId || null,
    has_paper: fd.get("has_paper") === "on",
    note: note || null,
    status: "submitted" as const,
    updated_at: new Date().toISOString(),
  };

  try {
    const claim = old
      ? (await sbPatch(`expense_claims?id=eq.${old.id}`, row), old)
      : await sbInsert<ExpenseClaim>("expense_claims", { ...row, teacher_id: staff.id });
    if (hasFile) {
      const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${staff.id}/${claim.id}-${Date.now().toString(36)}.${ext}`;
      await sbUpload(RECEIPT_BUCKET, path, file, file.type);
      await sbPatch(`expense_claims?id=eq.${claim.id}`, { receipt_path: path, receipt_name: file.name.slice(0, 200) || `收據.${ext}`, receipt_mime: file.type });
      if (old?.receipt_path) await sbRemoveFile(RECEIPT_BUCKET, old.receipt_path);
    }
    const action = !old ? "submit" : old.status === "returned" ? "resubmit" : "edit";
    await logEvent(claim.id, staff.id, action);
    await audit(actorOf(staff), `expense.${action}`, `expense_claims:${claim.id}`, { amount, vendor });
    // 新報帳或補件後重新送出：通知審核的人（待審核時自己改內容不通知，避免一直響）
    if (action !== "edit")
      await notifyReviewers(staff.id, {
        title: action === "submit" ? "有新的報帳待審核" : "報帳已補件，請再審核",
        body: `${staff.nickname ?? staff.name}：${vendor} $${ntd(amount)}（${purpose}）`.slice(0, 160),
        url: "/admin/expenses/review",
        tag: `expense-review-${claim.id}`,
      });

    // 同一張發票號碼已經報過（撤回的不算）：照樣送出，但提醒老師；審核頁也會標出來
    let warn: string | undefined;
    if (invoice) {
      const dup = await sbGet<{ id: string }[]>(`expense_claims?invoice_no=eq.${invoice}&status=neq.withdrawn&id=neq.${claim.id}&select=id`).catch(() => []);
      if (dup.length) warn = `發票 ${invoice} 之前已經報過帳，請確認沒有重複；如果是誤報，請撤回這一筆。`;
    }
    revalidate();
    return { ok: true, message: !old ? "已送出，等待審核" : old.status === "returned" ? "已重新送出，等待審核" : "已儲存", warn };
  } catch (e) {
    return NG(e instanceof Error ? e.message : "儲存失敗，請再試一次");
  }
}

// 老師撤回自己的報帳（待審核或退回時）
export async function withdrawClaim(fd: FormData) {
  const staff = await requireStaff();
  const c = await getClaim(str(fd, "id", 40));
  if (!c || c.teacher_id !== staff.id) throw new Error("找不到這筆報帳");
  if (c.status !== "submitted" && c.status !== "returned") throw new Error("已審核的報帳不能撤回，請找管理員或行政");
  await sbPatch(`expense_claims?id=eq.${c.id}`, { status: "withdrawn", updated_at: new Date().toISOString() });
  await logEvent(c.id, staff.id, "withdraw");
  await audit(actorOf(staff), "expense.withdraw", `expense_claims:${c.id}`);
  revalidate();
}

// 審核：核准（待審核 → 已核准）或退回補件（待審核／已核准 → 退回，一定要寫原因）
export async function reviewClaim(fd: FormData) {
  const staff = await requireExpenseReviewer();
  const c = await getClaim(str(fd, "id", 40));
  const decision = str(fd, "decision", 10);
  const note = str(fd, "review_note", 500);
  if (!c) throw new Error("找不到這筆報帳");
  const now = new Date().toISOString();
  if (decision === "approve") {
    if (c.status !== "submitted") throw new Error("這筆報帳已經處理過了，請重新整理");
    await sbPatch(`expense_claims?id=eq.${c.id}&status=eq.submitted`, { status: "approved", review_note: note || null, reviewed_by: staff.id, reviewed_at: now, updated_at: now });
    // 手機推播：告訴老師核准了；紙本還沒交的順便提醒
    if (c.teacher_id !== staff.id)
      notifyTeachers([c.teacher_id], {
        title: "報帳已核准",
        body: `${c.vendor} $${ntd(c.amount)}，會併入薪水一起轉帳。${c.has_paper && !c.paper_received_at ? "記得把紙本收據交給管理員或行政。" : ""}`.slice(0, 160),
        url: "/admin/expenses",
        tag: `expense-${c.id}`,
      });
  } else if (decision === "return") {
    if (c.status !== "submitted" && c.status !== "approved") throw new Error("這筆報帳不能退回，請重新整理");
    if (!note) throw new Error("退回時請寫原因，老師才知道要補什麼");
    await sbPatch(`expense_claims?id=eq.${c.id}`, { status: "returned", review_note: note, reviewed_by: staff.id, reviewed_at: now, updated_at: now });
    // 手機推播：通知報帳的老師補件（自己退回自己的不用通知）
    if (c.teacher_id !== staff.id)
      notifyTeachers([c.teacher_id], {
        title: "報帳被退回，請補件",
        body: `${c.vendor} $${ntd(c.amount)}：${note}`.slice(0, 160),
        url: "/admin/expenses",
        tag: `expense-${c.id}`,
      });
  } else {
    throw new Error("資料不正確");
  }
  await logEvent(c.id, staff.id, decision, note);
  await audit(actorOf(staff), `expense.${decision}`, `expense_claims:${c.id}`, { note: note || undefined });
  revalidate();
}

// 標記已付款：勾選的「已核准」報帳一次標記，記下併入哪個月的薪水
export async function payClaims(fd: FormData) {
  const staff = await requireExpenseReviewer();
  const month = str(fd, "payroll_month", 7);
  if (!MONTH.test(month)) throw new Error("請選併入哪個月的薪水");
  const ids = fd.getAll("ids").filter(isUuid);
  if (ids.length === 0) throw new Error("請先勾選要標記已付款的報帳");
  const now = new Date().toISOString();
  const rows = await sbGet<{ id: string; teacher_id: string; amount: number }[]>(`expense_claims?id=in.(${ids.join(",")})&status=eq.approved&select=id,teacher_id,amount`);
  if (rows.length === 0) throw new Error("勾選的報帳都已經處理過了，請重新整理");
  await sbPatch(`expense_claims?id=in.(${rows.map((r) => r.id).join(",")})&status=eq.approved`, {
    status: "paid", payroll_month: month, paid_at: now, paid_by: staff.id, updated_at: now,
  });
  for (const r of rows) await logEvent(r.id, staff.id, "pay", `併入 ${month} 薪資`);
  // 手機推播：每位老師只收一則，合計這次標記的金額
  const byTeacher = new Map<string, { n: number; sum: number }>();
  for (const r of rows) {
    const t = byTeacher.get(r.teacher_id) ?? { n: 0, sum: 0 };
    byTeacher.set(r.teacher_id, { n: t.n + 1, sum: t.sum + r.amount });
  }
  for (const [tid, t] of byTeacher)
    if (tid !== staff.id)
      notifyTeachers([tid], {
        title: "報帳款項已付款",
        body: `${t.n} 筆共 $${ntd(t.sum)}，併入 ${monthLabel(month)}薪資。`,
        url: "/admin/expenses",
        tag: `expense-pay-${month}`,
      });
  await audit(actorOf(staff), "expense.pay", "expense_claims", { month, ids: rows.map((r) => r.id) });
  revalidate();
}

// 取消已付款（標錯時用）：回到已核准
export async function unpayClaim(fd: FormData) {
  const staff = await requireExpenseReviewer();
  const c = await getClaim(str(fd, "id", 40));
  if (!c || c.status !== "paid") throw new Error("這筆報帳不是已付款，請重新整理");
  await sbPatch(`expense_claims?id=eq.${c.id}`, { status: "approved", payroll_month: null, paid_at: null, paid_by: null, updated_at: new Date().toISOString() });
  await logEvent(c.id, staff.id, "unpay");
  await audit(actorOf(staff), "expense.unpay", `expense_claims:${c.id}`);
  revalidate();
}

// 確認收到紙本正本（再按一次取消）
export async function togglePaper(fd: FormData) {
  const staff = await requireStaff();
  if (!canReviewExpenses(staff)) throw new Error("只有管理員或行政可以確認");
  const c = await getClaim(str(fd, "id", 40));
  if (!c) throw new Error("找不到這筆報帳");
  const on = !c.paper_received_at;
  await sbPatch(`expense_claims?id=eq.${c.id}`, { paper_received_at: on ? new Date().toISOString() : null });
  if (on) await logEvent(c.id, staff.id, "paper");
  await audit(actorOf(staff), on ? "expense.paper" : "expense.paper_undo", `expense_claims:${c.id}`);
  revalidate();
}

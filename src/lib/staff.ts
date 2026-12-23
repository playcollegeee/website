// 後台權限：取得目前登入的老師；沒登入就導向登入頁。
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { STAFF_COOKIE, verifyToken, type StaffToken } from "./session";
import { sbGet, supabaseConfig } from "./supabase";

export type Staff = {
  id: string;
  name: string;
  nickname: string | null;
  email: string | null;
  is_admin: boolean;
  is_office: boolean; // 行政：可審核報帳、看報帳報表（migration 0037）
};

export const getStaff = cache(async (): Promise<Staff | null> => {
  if (!supabaseConfig()) return null;
  const jar = await cookies();
  const tok = await verifyToken<StaffToken>(jar.get(STAFF_COOKIE)?.value);
  if (!tok) return null;
  // 每次都回資料庫確認：老師被停用就立刻失效
  const q = `teachers?id=eq.${tok.t}&active=eq.true&select=id,name,nickname,email,is_admin`;
  const rows = await sbGet<Staff[]>(`${q},is_office`)
    // 0037 還沒執行時沒有 is_office 欄位：改用舊欄位，當作不是行政
    .catch(() => sbGet<Omit<Staff, "is_office">[]>(q).then((r) => r.map((t) => ({ ...t, is_office: false }))))
    .catch(() => []);
  return rows[0] ?? null;
});

// 頁面與動作一開頭都要呼叫：requireStaff() 一般老師；requireStaff(true) 只限管理員
export async function requireStaff(adminOnly = false): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect("/login");
  if (adminOnly && !staff.is_admin) notFound();
  return staff;
}

// 報帳審核、報表：管理員或行政
export const canReviewExpenses = (s: Staff) => s.is_admin || s.is_office;
export async function requireExpenseReviewer(): Promise<Staff> {
  const staff = await requireStaff();
  if (!canReviewExpenses(staff)) notFound();
  return staff;
}

export const actorOf = (s: Staff) => `teacher:${s.id}`;

// 官方 LINE 家長訊息（2026-12-23）：管理員或行政
export const canHandleLine = (s: Staff) => s.is_admin || s.is_office;
export async function requireLineHandler(): Promise<Staff> {
  const staff = await requireStaff();
  if (!canHandleLine(staff)) notFound();
  return staff;
}

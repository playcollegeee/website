"use server";

import { revalidatePath } from "next/cache";
import { actorOf, requireStaff } from "@/lib/staff";
import { audit, isUuid, sbGet, sbInsert, sbPatch } from "@/lib/supabase";
import { str } from "@/lib/admin";
import { normPromo, PROMO_RE } from "@/lib/promo";

// 後台：朋友介紹優惠碼（2026-12-14，migration 0036）
export type PromoResult = { ok: boolean; message: string };
const OK = (message = "已儲存"): PromoResult => ({ ok: true, message });
const NG = (message: string): PromoResult => ({ ok: false, message });
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// 新增或修改一組碼（id 空白＝新增）
export async function savePromo(fd: FormData): Promise<PromoResult> {
  const staff = await requireStaff(true);
  const id = str(fd, "id", 40);
  const code = normPromo(str(fd, "code", 40));
  const referrer = str(fd, "referrer", 60);
  const starts = str(fd, "starts_on", 10);
  const ends = str(fd, "ends_on", 10);
  const maxRaw = str(fd, "max_uses", 6);
  const max = maxRaw ? Math.round(Number(maxRaw)) : null;
  if (!PROMO_RE.test(code)) return NG("優惠碼要 3～20 個英文字母或數字");
  if (!referrer) return NG("請填介紹人（只有後台看得到）");
  if ((starts && !DATE.test(starts)) || (ends && !DATE.test(ends))) return NG("日期格式不正確");
  if (starts && ends && ends < starts) return NG("結束日要在開始日之後");
  if (max !== null && (!Number.isFinite(max) || max < 1)) return NG("使用上限要是 1 以上的整數，不限請留白");
  const row = {
    code,
    referrer,
    starts_on: starts || null,
    ends_on: ends || null,
    max_uses: max,
    stackable: fd.get("stackable") === "on",
    active: fd.get("active") === "on",
    note: str(fd, "note", 300) || null,
    updated_at: new Date().toISOString(),
  };
  const dup = await sbGet<{ id: string }[]>(`promo_codes?code=eq.${code}&select=id`);
  if (dup.some((d) => d.id !== id)) return NG(`「${code}」已經有人用了，請換一個`);
  try {
    if (id) {
      if (!isUuid(id)) return NG("資料不正確");
      await sbPatch(`promo_codes?id=eq.${id}`, row);
      await audit(actorOf(staff), "promo.update", `promo_codes:${id}`, { code });
    } else {
      const r = await sbInsert<{ id: string }[]>("promo_codes", { ...row, created_by: staff.id });
      await audit(actorOf(staff), "promo.create", `promo_codes:${r[0]?.id ?? ""}`, { code });
    }
  } catch (e) {
    return NG(e instanceof Error ? e.message : "儲存失敗");
  }
  revalidatePath("/admin/promos");
  return OK(id ? "已儲存" : `已建立「${code}」`);
}

// 各課程的朋友介紹優惠金額：一次存一整張表（runs = [{id, amount}]）
export async function saveRunPromoAmounts(fd: FormData): Promise<PromoResult> {
  const staff = await requireStaff(true);
  const changes: { id: string; amount: number }[] = [];
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("amt_") || typeof v !== "string") continue;
    const id = k.slice(4);
    const n = v.trim() === "" ? 0 : Math.round(Number(v));
    if (!isUuid(id)) continue;
    if (!Number.isFinite(n) || n < 0 || n > 100000) return NG("折抵金額要是 0 以上的整數");
    changes.push({ id, amount: n });
  }
  try {
    const now = await sbGet<{ id: string; promo_amount: number }[]>(
      changes.length ? `activity_runs?id=in.(${changes.map((c) => c.id).join(",")})&select=id,promo_amount` : "activity_runs?id=is.null&select=id,promo_amount",
    );
    const cur = new Map(now.map((r) => [r.id, r.promo_amount]));
    let n = 0;
    for (const c of changes) {
      if (!cur.has(c.id) || cur.get(c.id) === c.amount) continue;
      await sbPatch(`activity_runs?id=eq.${c.id}`, { promo_amount: c.amount });
      await audit(actorOf(staff), "run.promo_amount", `activity_runs:${c.id}`, { amount: c.amount });
      n++;
    }
    revalidatePath("/admin/promos");
    return OK(n ? `已更新 ${n} 個課程` : "沒有變動");
  } catch (e) {
    return NG(e instanceof Error ? e.message : "儲存失敗");
  }
}

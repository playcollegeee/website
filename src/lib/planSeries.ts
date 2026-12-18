// 月份主題兩個系列的主題與報名（migration 0039）：伺服器端讀取，規劃頁與會議室共用
import { sbGet } from "@/lib/supabase";
import type { PlanSeries } from "@/lib/plans";

export async function loadSeries(planId: string, kind: string): Promise<PlanSeries[]> {
  if (kind !== "month") return [];
  // 0039 還沒執行時當作沒有
  return sbGet<PlanSeries[]>(`plan_series?plan_id=eq.${planId}&select=*,run:activity_runs(id,title,status)`).catch(() => []);
}

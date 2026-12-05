import { requireStaff } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";
import { OFFICE_KIND } from "@/lib/plans";
import PlanView from "../plans/PlanView";

export const metadata = { title: "行政會議" };
export const maxDuration = 60; // 會議逐字稿轉文字、AI 整理最多等 60 秒

// 行政會議（2026-12-06，0032）：不屬於課程規劃的會議都放在這一頁。
// 資料用 plans 裡唯一一份 kind = admin 的規劃當容器，畫面沿用規劃頁（不顯示時程安排與主題）。
export default async function OfficePage() {
  await requireStaff();
  const rows = await sbGet<{ id: string }[]>(`plans?kind=eq.${OFFICE_KIND}&select=id&limit=1`).catch(() => []);
  if (rows[0]) return <PlanView id={rows[0].id} />;
  return (
    <div className="adm-panel">
      <h1>🗂️ 行政會議</h1>
      <p className="notice err">資料庫還沒更新（migration 0032），請管理員先在 Supabase 執行。</p>
    </div>
  );
}

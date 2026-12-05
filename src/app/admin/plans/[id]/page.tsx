import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/staff";
import { sbGet, isUuid } from "@/lib/supabase";
import { OFFICE_KIND } from "@/lib/plans";
import PlanView from "../PlanView";

export const metadata = { title: "課程規劃" };
export const maxDuration = 60; // 會議逐字稿轉文字、AI 整理最多等 60 秒

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  // 行政會議那一份一律在 /admin/office 顯示（左邊選單才會亮對）
  if (isUuid(id)) {
    const k = await sbGet<{ kind: string }[]>(`plans?id=eq.${id}&select=kind`).catch(() => []);
    if (k[0]?.kind === OFFICE_KIND) redirect("/admin/office");
  }
  return <PlanView id={id} />;
}

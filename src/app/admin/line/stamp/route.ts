import { NextResponse } from "next/server";
import { canHandleLine, getStaff } from "@/lib/staff";
import { sbGet } from "@/lib/supabase";

// LINE 家長訊息頁自動更新（2026-12-24）：回傳「最新訊息時間＋最新草稿更新時間」當指紋。
// 頁面開著時每 15 秒問一次，指紋變了才重新整理；只讀兩個小欄位，負擔很輕。
export const dynamic = "force-dynamic";

export async function GET() {
  const staff = await getStaff();
  if (!staff || !canHandleLine(staff)) return NextResponse.json({ error: "請重新登入" }, { status: 401 });
  try {
    const [m, d] = await Promise.all([
      sbGet<{ created_at: string }[]>("line_messages?select=created_at&order=created_at.desc&limit=1"),
      sbGet<{ updated_at: string }[]>("line_drafts?select=updated_at&order=updated_at.desc&limit=1"),
    ]);
    const stamp = `${m[0]?.created_at ?? "-"}|${d[0]?.updated_at ?? "-"}`;
    return NextResponse.json({ stamp }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "讀取失敗" }, { status: 502 });
  }
}

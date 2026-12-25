import type { Metadata, Viewport } from "next";
import { appMetadata, appViewport } from "@/lib/pwa";
import AppServiceWorker from "./AppServiceWorker";
import { canHandleLine, canReviewExpenses, requireStaff } from "@/lib/staff";
import { sbFetch } from "@/lib/supabase";
import { logout } from "../login/actions";
import AdminNav, { type NavGroup } from "./AdminNav";
import PendingFeedback from "./PendingFeedback";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "後台", template: "%s｜玩學院後台" },
  robots: { index: false, follow: false },
  // 可以「加到手機主畫面」當 App 用（PWA，2026-12-18）
  ...appMetadata,
};
export const viewport: Viewport = appViewport;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  // 選單上的待處理筆數（表還沒建立時當 0）
  // 2026-12-25 加速：原本一筆一筆依序查（約 7 輪，每換一頁都要多等），改成全部同時查
  const countOf = (q: string) =>
    sbFetch(q, { method: "HEAD", headers: { Prefer: "count=exact" } })
      .then((r) => (r.ok ? Number(r.headers.get("content-range")?.split("/")[1] ?? 0) : 0))
      .catch(() => 0);
  const reviewer = canReviewExpenses(staff);
  const lineHandler = canHandleLine(staff);
  const zero = Promise.resolve(0);
  const [pending, myTasks, newLeads, toVerify, myReturned, toReview, lineOpen] = await Promise.all([
    // 待審核的線上報名
    countOf("registration_requests?status=eq.pending&select=id"),
    // 指派給我、還沒完成的規劃待辦
    countOf(`plan_tasks?assignee_ids=cs.{${staff.id}}&done_at=is.null&select=id`),
    // 官網新詢問（未處理），只有管理員看得到
    staff.is_admin ? countOf("leads?status=eq.new&select=id") : zero,
    // 活動報名：家長已回填末五碼、等待對帳
    staff.is_admin ? countOf("activity_bookings?status=eq.pending&pay_last5=not.is.null&select=id") : zero,
    // 報帳：我被退回的筆數；管理員與行政另外看待審核筆數
    countOf(`expense_claims?teacher_id=eq.${staff.id}&status=eq.returned&select=id`),
    reviewer ? countOf("expense_claims?status=eq.submitted&select=id") : zero,
    // 官方 LINE 待回覆的家長訊息（管理員、行政）
    lineHandler ? countOf("line_drafts?status=in.(drafting,pending,failed)&select=id") : zero,
  ]);

  // 依用途分類：每天上課 → 學生與家長 → 課程 → 招生與官網 → 系統設定
  // 後台選單分類（2026-11-29 重新整理：一類只放同一件事，管理員才看得到後三類）
  const groups: NavGroup[] = [
    {
      title: "每天上課",
      color: "blue",
      items: [
        { href: "/admin", label: "今日課程", icon: "📅" },
        { href: "/admin/timesheet", label: "打卡紀錄", icon: "⏱️" },
      ],
    },
    {
      title: "學生與家長",
      color: "green",
      items: [
        { href: "/admin/students", label: "學生名冊", icon: "🧒" },
        { href: "/admin/registrations", label: "新生報名審核", icon: "📝", badge: pending },
        { href: "/admin/cards", label: "學生卡片", icon: "💳" },
        ...(lineHandler ? [{ href: "/admin/line", label: "LINE 家長訊息", icon: "💚", badge: lineOpen }] : []),
      ],
    },
    {
      title: "課程與教學",
      color: "yellow",
      items: [
        { href: "/admin/classes", label: "開班與排課", icon: "🏫" },
        { href: "/admin/lessons", label: "教案庫", icon: "📚" },
        { href: "/admin/plans", label: "課程規劃與會議", icon: "🗓️", badge: myTasks, also: ["/admin/meetings"] },
        { href: "/admin/office", label: "行政會議", icon: "🗂️" },
      ],
    },
    {
      title: "報帳",
      color: "red",
      items: [
        { href: "/admin/expenses", label: "我的報帳", icon: "🧾", badge: myReturned },
        ...(reviewer ? [{ href: "/admin/expenses/review", label: "報帳審核", icon: "✅", badge: toReview }] : []),
      ],
    },
    ...(staff.is_admin
      ? [
          {
            title: "活動與營隊報名",
            color: "red",
            items: [
              { href: "/admin/events", label: "活動報名", icon: "🎟️", badge: toVerify },
              { href: "/admin/camps", label: "冬夏令營頁面", icon: "🏕️" },
              { href: "/admin/contacts", label: "活動名單", icon: "📇" },
              { href: "/admin/promos", label: "朋友介紹優惠碼", icon: "🎁" },
            ],
          },
          {
            title: "官網",
            color: "blue",
            items: [
              { href: "/admin/leads", label: "官網詢問", icon: "💬", badge: newLeads },
              { href: "/admin/site-sections", label: "公告與區塊開關", icon: "🎛️" },
              { href: "/admin/activities", label: "活動系列", icon: "🎪" },
              { href: "/admin/photos", label: "官網照片", icon: "🖼️" },
            ],
          },
          {
            title: "系統設定",
            color: "gray",
            items: [
              { href: "/admin/teachers", label: "老師帳號", icon: "👩‍🏫" },
              { href: "/admin/lesson-settings", label: "課程分類與標籤", icon: "🏷️" },
              { href: "/admin/devices", label: "讀卡站", icon: "📟" },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="adm adm-shell">
      <AdminNav
        groups={groups}
        me={staff.nickname ?? staff.name}
        logout={
          <form action={logout}>
            <button type="submit" className="adm-menu-link">
              <span className="adm-ico" aria-hidden="true">🚪</span>
              <span className="adm-label">登出</span>
            </button>
          </form>
        }
      />
      <main id="main" className="adm-main">{children}</main>
      <PendingFeedback />
      <AppServiceWorker />
    </div>
  );
}

import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import ImportForm from "./ImportForm";

export const metadata = { title: "匯入舊紀錄" };

// 後台：把舊 Google 表單回覆、Excel、紙本整理的名單整批貼上，補進孩子的學習歷程
export default async function ImportPage() {
  await requireStaff(true);
  return (
    <>
      <p className="hint"><Link href="/admin/contacts">← 活動名單</Link></p>
      <h1>匯入舊紀錄</h1>
      <div className="adm-panel">
        <h2>怎麼用</h2>
        <ol className="lh-steps">
          <li>打開舊的 Google 表單回覆試算表（或 Excel），選取整張表（含第一列欄名），按 Ctrl＋C 複製。</li>
          <li>貼到下面的框框。系統會自己認「日期、孩子姓名、電話、課程、年級、家長」這幾欄，其他欄位不用刪。</li>
          <li>一份表單只有一個活動時，在「這批的課程名稱」和「上課日期」填一次就好（表單的時間戳記是填表時間，不一定是上課那天）。</li>
          <li>按「先預覽」確認，沒問題再按「確定匯入」。同一支電話＝同一個家庭；名單裡沒有的家庭和孩子會自動新增（不會勾「同意收訊息」）。</li>
        </ol>
        <p className="hint">重複貼同一份也沒關係：同一位孩子、同一天、同名課程只會留一筆。</p>
      </div>
      <ImportForm />
    </>
  );
}

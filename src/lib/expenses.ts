// 老師報帳（migration 0037）共用常數與型別。瀏覽器元件也會引用，這裡不要引入伺服器專用的東西。

export const RECEIPT_BUCKET = "receipts";
export const RECEIPT_MAX_BYTES = 4 * 1024 * 1024; // 經過 server action 上傳，上限 4 MB（照片會先在瀏覽器縮小）
export const RECEIPT_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export type ExpenseStatus = "submitted" | "returned" | "approved" | "paid" | "withdrawn";

export const STATUS_LABEL: Record<ExpenseStatus, string> = {
  submitted: "待審核",
  returned: "退回補件",
  approved: "已核准，待付款",
  paid: "已付款",
  withdrawn: "已撤回",
};
export const STATUS_TAG: Record<ExpenseStatus, string> = {
  submitted: "tag-yellow",
  returned: "tag-red",
  approved: "tag-blue",
  paid: "tag-green",
  withdrawn: "tag-gray",
};

export type ExpenseCategory = { id: string; name: string; sort: number; active: boolean };

export type ExpenseClaim = {
  id: string;
  teacher_id: string;
  spent_on: string;
  amount: number;
  vendor: string;
  category_id: string | null;
  purpose: string;
  invoice_no: string | null;
  buyer_tax_id: string | null;
  has_paper: boolean;
  paper_received_at: string | null;
  note: string | null;
  receipt_path: string | null;
  receipt_name: string | null;
  receipt_mime: string | null;
  status: ExpenseStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  payroll_month: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseEvent = {
  id: number;
  claim_id: string;
  actor_id: string | null;
  action: string;
  note: string | null;
  created_at: string;
};

export const EVENT_LABEL: Record<string, string> = {
  submit: "送出報帳",
  edit: "修改內容",
  resubmit: "補件後重新送出",
  withdraw: "撤回",
  approve: "核准",
  return: "退回補件",
  pay: "標記已付款",
  unpay: "取消已付款",
  paper: "確認收到紙本正本",
};

// AI 從收據讀到的欄位：名稱和報帳表單的欄位一致，沒讀到是空字串
export type ReceiptRead = Record<"spent_on" | "amount" | "vendor" | "invoice_no" | "buyer_tax_id" | "purpose" | "category_id", string>;
export type ReceiptReadResult = { ok: true; data: ReceiptRead } | { ok: false; message: string };
export const READ_LABEL: Record<keyof ReceiptRead, string> = {
  spent_on: "消費日期",
  amount: "金額",
  vendor: "店家",
  invoice_no: "發票號碼",
  buyer_tax_id: "統編",
  purpose: "用途",
  category_id: "分類",
};

// 統一發票號碼：兩個英文字母＋8 碼數字（輸入時容許空白、橫線、小寫）
export const normInvoice = (s: string) => s.toUpperCase().replace(/[\s-]/g, "");
export const INVOICE_RE = /^[A-Z]{2}\d{8}$/;
export const TAX_ID_RE = /^\d{8}$/;

// 新台幣金額 1,234
export const ntd = (n: number) => n.toLocaleString("zh-TW");

// 薪資月份 2026-12 → 2026 年 12 月
export const monthLabel = (m: string) => {
  const [y, mm] = m.split("-");
  return `${y} 年 ${Number(mm)} 月`;
};

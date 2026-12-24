// 報名表匿名步驟統計（2026-12-24，migration 0041）：官網表單、API、後台共用的步驟與欄位代號。
// 只記「走到第幾步」和「漏填哪一欄」，不記任何填寫內容。
export const SIGNUP_STEPS = [
  { step: 1, label: "打開報名頁" },
  { step: 2, label: "看到報名表" },
  { step: 3, label: "開始填" },
  { step: 4, label: "填完參加者" },
  { step: 5, label: "填完聯絡方式" },
  { step: 6, label: "勾完兩項同意" },
  { step: 7, label: "按送出（都有填好）" },
  { step: 8, label: "報名成功" },
] as const;

export const MISSING_LABEL: Record<string, string> = {
  slot: "選場次",
  plan: "選方案份數",
  name: "參加者姓名",
  grade: "年級",
  care: "注意事項同意",
  phone: "手機",
  email: "Email",
  socialName: "私訊用的名字",
  question: "活動自訂題目",
  refundAck: "同意取消與更改辦法",
  consent: "同意個資告知",
  server: "送出後系統回覆錯誤",
};

export const SOURCE_LABEL = { ad: "付費廣告", social: "FB／IG", search: "搜尋引擎", other: "LINE、其他" } as const;
export type SignupSource = keyof typeof SOURCE_LABEL;

// 從網址參數與來源網站判斷大致來源；只回傳分類，不保留網址
export function sourceOf(search: string, referrer: string): SignupSource {
  const q = new URLSearchParams(search);
  if (/^(paid|cpc|ppc|ads?)/i.test(q.get("utm_medium") ?? "") || q.has("gclid")) return "ad";
  let host = "";
  try {
    host = new URL(referrer).hostname;
  } catch {}
  if (q.has("fbclid") || /(^|\.)(facebook|instagram|threads)\.(com|net)$/.test(host)) return "social";
  if (/(^|\.)(google|bing|yahoo|duckduckgo)\./.test(host)) return "search";
  return "other";
}

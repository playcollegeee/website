// Meta 像素（資料集）設定（2026-12-26 使用者要求裝上，用來看 FB／IG 廣告帶來多少報名）
// 資料集編號不是機密（會出現在每個網頁的原始碼裡），所以直接寫在這裡；改成空字串＝不載入像素
// 事件規則：
//   PageView：官網各頁（後台、登入、讀卡站不載入）
//   Lead：活動／營隊報名送出成功（瀏覽器端）
//   Purchase：後台按「確認收款」（伺服器端 Conversions API，金鑰 META_CAPI_TOKEN 由使用者自己貼到 Vercel）
// 兒童個資：絕不把姓名、電話、Email、孩子資料傳給 Meta；只傳報名編號、金額、瀏覽器編號（_fbp／_fbc）
export const META_PIXEL_ID = "1906872603671881"; // 資料集「玩學院官網」（商家資產管理組合「玩學院」）

type Fbq = (...args: unknown[]) => void;

// 瀏覽器端送事件；像素沒載入（沒設定編號、被擋廣告外掛擋掉）時什麼都不做
export function trackMeta(event: string, params: Record<string, unknown>, eventId: string) {
  if (!META_PIXEL_ID || typeof window === "undefined") return;
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  if (typeof fbq === "function") fbq("track", event, params, { eventID: eventId });
}

// 讀 Meta 像素在本網域存的瀏覽器編號，報名時一起送到伺服器，確認收款時才配得回同一位訪客
export function metaCookies(): { fbp: string; fbc: string } {
  if (typeof document === "undefined") return { fbp: "", fbc: "" };
  const get = (k: string) => document.cookie.split("; ").find((c) => c.startsWith(`${k}=`))?.slice(k.length + 1) ?? "";
  return { fbp: get("_fbp"), fbc: get("_fbc") };
}

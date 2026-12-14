// 朋友介紹優惠碼（2026-12-14，migration 0036）：瀏覽器與伺服器共用的型別與小工具
export type PromoCode = {
  id: string;
  code: string;
  referrer: string;
  starts_on: string | null;
  ends_on: string | null;
  max_uses: number | null;
  stackable: boolean; // 可以和早鳥價、多梯優惠一起用
  active: boolean;
  note: string | null;
  created_at: string;
};

// 報名表「套用」後拿到的資訊（不含介紹人等後台資料）。
// 折抵金額每個活動／營隊梯次不同（activity_runs.promo_amount），amounts 是 開課id → 每位折抵（0＝這個活動不折）
export type PromoPreview = { code: string; stackable: boolean; amounts: Record<string, number> };

// 家長輸入不分大小寫、空白與符號都拿掉
export const normPromo = (v: unknown) => (typeof v === "string" ? v.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 20) : "");
export const PROMO_RE = /^[A-Z0-9]{3,20}$/;

// 這一筆報名能不能折：可併用的碼一律折；不能併用的碼遇到早鳥價或多梯優惠就不折（只記介紹人）
export const promoApplies = (p: Pick<PromoPreview, "stackable">, early: boolean, otherDiscount: number) =>
  p.stackable || (!early && otherDiscount <= 0);

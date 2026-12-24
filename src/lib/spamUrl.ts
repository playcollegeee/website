// 舊 WordPress 網站被入侵時（2026-10），駭客在首頁後面掛了大量假商品網址，
// 例如 /?o=14145773611100、/?product/review/123、/?productSearch/pictureSearch?id=123、/?shop/sold?id=top123。
// 新網站不看這些參數，會照常顯示首頁，Google 因此把它們留在索引裡。
// 認出這些網址後回 410（已永久移除），Google 才會拿掉。
// 規則刻意寫窄：廣告與分享常見的參數（utm_*、fbclid、gclid…）都不會被擋到。
const SPAM_QUERY = /^\?(?:o=[a-z]*\d+(?:&|$)|(?:productSearch|product|shop)\/)/i;

export function isSpamHomeQuery(search: string): boolean {
  if (!search) return false;
  // 有些爬蟲會把斜線編碼成 %2F
  return SPAM_QUERY.test(search.replace(/%2F/gi, "/"));
}

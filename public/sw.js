// 玩學院後台 App（PWA）的 service worker（2026-12-18）
// 只做一件事：老師在後台或登入頁時如果沒有網路，顯示「目前沒有網路」頁面，而不是瀏覽器的錯誤畫面。
// 不快取任何後台頁面與資料（含學生個資），官網頁面完全不經過這裡。
const CACHE = "pc-app-v1";
const OFFLINE = "/app/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/app/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const path = new URL(req.url).pathname;
  // 沒網路提示頁上的圖示
  if (path === "/app/icon-192.png") {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }
  if (req.mode !== "navigate") return;
  if (!path.startsWith("/admin") && !path.startsWith("/login")) return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
});

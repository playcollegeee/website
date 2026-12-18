// 玩學院後台 App（PWA）的 service worker（2026-12-18）
// 1. 老師在後台或登入頁時如果沒有網路，顯示「目前沒有網路」頁面，而不是瀏覽器的錯誤畫面。
// 2. 推播通知（報帳退回、排到新課程等）：顯示通知，點了打開對應的後台頁面
// 不快取任何後台頁面與資料（含學生個資），官網頁面完全不經過這裡。
const CACHE = "pc-app-v2";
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

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || "玩學院後台", {
      body: d.body || "",
      icon: "/app/icon-192.png",
      badge: "/app/badge-96.png",
      tag: d.tag || undefined,
      data: { url: typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/admin" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) return win.focus().then(() => win.navigate(url)).catch(() => self.clients.openWindow(url));
      return self.clients.openWindow(url);
    }),
  );
});

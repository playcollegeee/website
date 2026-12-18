"use client";

import { useEffect } from "react";

// 註冊 public/sw.js：讓後台可以「加到主畫面」當 App 用，沒網路時顯示提示頁（不快取任何資料）
export default function AppServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}

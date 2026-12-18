// 後台 App（PWA，2026-12-18）共用的小工具：判斷是不是從手機主畫面圖示打開
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

// 後台與登入頁共用的 App 設定（manifest、iPhone 主畫面標題、狀態列）
export const appMetadata = {
  manifest: "/app/manifest.webmanifest",
  appleWebApp: { capable: true, title: "玩學院後台", statusBarStyle: "default" as const },
};
export const appViewport = { themeColor: "#FDFBF2" };

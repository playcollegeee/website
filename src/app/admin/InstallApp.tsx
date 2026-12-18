"use client";

import { useEffect, useState } from "react";
import { isStandalone } from "@/lib/pwa";

// 「把後台加到手機主畫面」說明卡（2026-12-18，PWA）
// - 已經是從主畫面圖示打開（App 模式）就不顯示
// - Android／電腦 Chrome：瀏覽器允許時直接顯示「安裝」按鈕
// - iPhone／iPad：iOS 不能用按鈕安裝，改顯示三步驟說明（Safari 與 Chrome 步驟不同，2026-12-18 使用者補充 Chrome 的）
// - 今日課程頁上的卡片可以按「之後再說」收起；「我的帳號」頁一直顯示（place="account"）

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Kind = "hidden" | "prompt" | "ios" | "ios-chrome" | "android" | "installed";

const HIDE_KEY = "pc_app_card_hidden";

// 在頁面載入前就攔下安裝事件（事件可能比 React 畫面先到）
let saved: PromptEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    saved = e as PromptEvent;
    window.dispatchEvent(new Event("pc-installable"));
  });
}

export default function InstallApp({ place = "home" }: { place?: "home" | "account" }) {
  const [kind, setKind] = useState<Kind>("hidden");

  useEffect(() => {
    if (isStandalone()) {
      setKind(place === "account" ? "installed" : "hidden");
      return;
    }
    if (place === "home" && localStorage.getItem(HIDE_KEY)) return;
    const ua = navigator.userAgent;
    // iPadOS 會假裝成 Mac，用觸控點數判斷
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    const pick = () => setKind(saved ? "prompt" : ios ? (/CriOS/.test(ua) ? "ios-chrome" : "ios") : android ? "android" : "hidden");
    pick();
    window.addEventListener("pc-installable", pick);
    const done = () => setKind(place === "account" ? "installed" : "hidden");
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("pc-installable", pick);
      window.removeEventListener("appinstalled", done);
    };
  }, [place]);

  if (kind === "hidden") return null;

  if (kind === "installed") {
    return (
      <section className="adm-panel adm-app" aria-label="手機 App">
        <h2>📱 玩學院後台 App</h2>
        <p className="hint">你現在就是從主畫面的 App 打開的，登入會保留 30 天。</p>
      </section>
    );
  }

  const install = async () => {
    if (!saved) return;
    await saved.prompt();
    const { outcome } = await saved.userChoice;
    saved = null;
    if (outcome === "accepted") setKind(place === "account" ? "installed" : "hidden");
  };
  const later = () => {
    localStorage.setItem(HIDE_KEY, "1");
    setKind("hidden");
  };

  return (
    <section className="adm-panel adm-app" aria-label="把後台加到手機主畫面">
      <img src="/app/icon-192.png" alt="" width={56} height={56} className="adm-app-icon" />
      <div className="adm-app-body">
        <h2>把後台加到手機主畫面</h2>
        <p className="hint">之後點「玩學院後台」圖示就直接打開，像 App 一樣，登入一次可以用 30 天。</p>
        {kind === "prompt" && (
          <div className="btn-row">
            <button type="button" className="btn primary btn-sm" onClick={install}>📲 安裝 App</button>
            {place === "home" && <button type="button" className="btn btn-sm" onClick={later}>之後再說</button>}
          </div>
        )}
        {(kind === "ios" || kind === "ios-chrome") && (
          <>
            {kind === "ios-chrome" ? (
              <ol className="adm-app-steps">
                <li>點 Chrome 左上角的「<b>分享</b>」按鈕 <span aria-hidden="true">⬆️</span></li>
                <li>點「<b>檢視更多</b>」</li>
                <li>點「<b>加入主畫面</b>」→「新增」，主畫面就會出現玩學院圖示</li>
              </ol>
            ) : (
              <ol className="adm-app-steps">
                <li>Safari：點畫面下方的「<b>分享</b>」按鈕 <span aria-hidden="true">⬆️</span></li>
                <li>往下滑，點「<b>加入主畫面</b>」</li>
                <li>右上角點「<b>新增</b>」，主畫面就會出現玩學院圖示</li>
              </ol>
            )}
            {place === "home" && (
              <div className="btn-row">
                <button type="button" className="btn btn-sm" onClick={later}>知道了</button>
              </div>
            )}
          </>
        )}
        {kind === "android" && (
          <>
            <ol className="adm-app-steps">
              <li>點瀏覽器右上角的「<b>⋮</b>」選單</li>
              <li>點「<b>加到主畫面</b>」或「<b>安裝應用程式</b>」</li>
              <li>按「安裝」，主畫面就會出現玩學院圖示</li>
            </ol>
            {place === "home" && (
              <div className="btn-row">
                <button type="button" className="btn btn-sm" onClick={later}>知道了</button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { isStandalone } from "@/lib/pwa";
import { pushTest, removePushSubscription, savePushSubscription } from "./push-actions";

// 手機推播通知開關（2026-12-18）
// - place="home"：今日課程頁，只在「可以開、還沒開」時出現一張小卡（可按「之後再說」收起）
// - place="account"：我的帳號頁，一直顯示目前狀態、開關與測試按鈕
// iPhone 只有「加到主畫面」打開的 App 才能收通知（iOS 16.4 以上），在 Safari 裡會提示先加到主畫面

type State = "loading" | "unsupported" | "ios-browser" | "denied" | "off" | "on";
const HIDE_KEY = "pc_push_card_hidden";

function b64ToBytes(s: string) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  return "電腦";
}

export default function PushToggle({ vapidKey, place = "account" }: { vapidKey: string | null; place?: "home" | "account" }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    (async () => {
      const ua = navigator.userAgent;
      const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !isStandalone() ? "ios-browser" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        const key = b64ToBytes(vapidKey);
        if (!sameKey(sub.options.applicationServerKey, key)) {
          // 伺服器金鑰換過：舊訂閱失效，自動重新訂閱
          await sub.unsubscribe().catch(() => {});
          const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => null);
          if (fresh) await savePushSubscription(fresh.toJSON() as never, deviceName());
          return setState(fresh ? "on" : "off");
        }
        // 每次打開都同步一次（換老師登入同一台手機時，訂閱跟著換人）
        void savePushSubscription(sub.toJSON() as never, deviceName());
        return setState("on");
      }
      setState("off");
    })().catch(() => setState("unsupported"));
    if (place === "home" && localStorage.getItem(HIDE_KEY)) setHidden(true);
  }, [vapidKey, place]);

  const enable = async () => {
    if (!vapidKey) return;
    setBusy(true);
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidKey) });
      const r = await savePushSubscription(sub.toJSON() as never, deviceName());
      if (!r.ok) {
        await sub.unsubscribe().catch(() => {});
        setMsg(r.error ?? "開啟失敗，請再試一次");
        return;
      }
      setState("on");
      setMsg("通知已開啟 🎉");
    } catch {
      setMsg("開啟失敗，請再試一次");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    setMsg("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe().catch(() => {});
      }
      setState("off");
      setMsg("這台裝置已關閉通知。");
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    const r = await pushTest().catch(() => ({ ok: false, message: "送出失敗，請再試一次" }));
    setMsg(r.message);
    setBusy(false);
  };

  if (place === "home") {
    if (hidden || state !== "off") return null;
    return (
      <section className="adm-panel adm-app" aria-label="開啟手機通知">
        <span className="adm-app-emoji" aria-hidden="true">🔔</span>
        <div className="adm-app-body">
          <h2>開啟手機通知</h2>
          <p className="hint">報帳有進度、被排到新課程或上課時間異動時，手機會跳通知提醒你。</p>
          <div className="btn-row">
            <button type="button" className="btn primary btn-sm" onClick={enable} disabled={busy}>{busy ? "開啟中…" : "🔔 開啟通知"}</button>
            <button type="button" className="btn btn-sm" onClick={() => { localStorage.setItem(HIDE_KEY, "1"); setHidden(true); }}>之後再說</button>
          </div>
          {msg && <p className="notice err" role="alert">{msg}</p>}
        </div>
      </section>
    );
  }

  return (
    <section className="adm-panel adm-form adm-narrow adm-push" aria-label="手機通知">
      <h2>🔔 手機通知</h2>
      <p className="hint">報帳核准、退回或付款，被排到新課程，或上課時間異動時通知你；管理員與行政也會收到新報帳待審核的通知。每台手機要各自開啟。</p>
      {state === "loading" && <p className="hint">檢查中…</p>}
      {state === "ios-browser" && <p className="notice">iPhone 要先把後台「加到主畫面」，從主畫面的玩學院圖示打開，才能開啟通知（iOS 16.4 以上）。</p>}
      {state === "unsupported" && <p className="notice">這個瀏覽器不支援通知。手機請用 Chrome（Android）或加到主畫面的 App（iPhone）。</p>}
      {state === "denied" && <p className="notice">通知被封鎖了。請到手機的「設定 → 通知」找到玩學院後台（或瀏覽器的網站設定）改成允許，再回來這頁。</p>}
      {state === "off" && (
        <div className="btn-row">
          <button type="button" className="btn primary btn-sm" onClick={enable} disabled={busy}>{busy ? "開啟中…" : "🔔 在這台裝置開啟通知"}</button>
        </div>
      )}
      {state === "on" && (
        <>
          <p className="notice ok" role="status">✅ 這台裝置已開啟通知</p>
          <div className="btn-row">
            <button type="button" className="btn btn-sm" onClick={test} disabled={busy}>傳一則測試通知</button>
            <button type="button" className="btn btn-sm" onClick={disable} disabled={busy}>關閉這台的通知</button>
          </div>
        </>
      )}
      {msg && <p className="hint" role="status" style={{ marginTop: 10 }}>{msg}</p>}
    </section>
  );
}

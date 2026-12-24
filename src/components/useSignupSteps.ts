"use client";

import { useCallback, useEffect, useRef } from "react";
import { sourceOf, type SignupSource } from "@/lib/signupSteps";

// 報名表匿名步驟統計：每打開一次頁面產生一個隨機編號（只放在記憶體，不寫 Cookie），
// 往前走一步才送一次。統計失敗不影響報名。
export function useSignupSteps(runId: string) {
  const formRef = useRef<HTMLFormElement>(null);
  const id = useRef("");
  const reached = useRef(0);
  const source = useRef<SignupSource>("other");

  const send = useCallback(
    (step: number, missing: string[] = []) => {
      if (!id.current || (step <= reached.current && missing.length === 0)) return;
      reached.current = Math.max(reached.current, step);
      const body = JSON.stringify({
        id: id.current,
        runId,
        step: reached.current,
        missing,
        source: source.current,
        device: window.matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop",
      });
      try {
        if (!navigator.sendBeacon?.("/api/signup-step", body)) void fetch("/api/signup-step", { method: "POST", body, keepalive: true }).catch(() => {});
      } catch {}
    },
    [runId],
  );

  useEffect(() => {
    if (navigator.webdriver) return; // 自動化程式不列入
    if (!id.current) {
      if (typeof crypto.randomUUID !== "function") return;
      id.current = crypto.randomUUID();
      source.current = sourceOf(window.location.search, document.referrer);
    }
    send(1);
    const form = formRef.current;
    if (!form || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        send(2);
        io.disconnect();
      },
      { rootMargin: "0px 0px -25% 0px" },
    );
    io.observe(form);
    return () => io.disconnect();
  }, [send]);

  // 依目前畫面上的欄位判斷走到哪裡：前一段沒填完，不會算進下一段
  const touch = useCallback(() => {
    setTimeout(() => {
      const form = formRef.current;
      if (!form) return;
      const fields = [...form.elements] as HTMLInputElement[];
      const ok = (test: (key: string) => boolean) => {
        const list = fields.filter((el) => test(fieldKey(el)));
        return list.length > 0 && list.every((el) => el.validity.valid);
      };
      let step = 3;
      if (ok((k) => ["name", "grade", "care"].includes(k))) {
        step = 4;
        if (ok((k) => ["phone", "email", "socialName", "question"].includes(k))) {
          step = 5;
          if (ok((k) => ["refundAck", "consent"].includes(k))) step = 6;
        }
      }
      send(step);
    }, 0);
  }, [send]);

  // 按下送出時，把漏填的欄位代號記下來（只記是哪一欄，不記內容）
  const pressSubmit = useCallback(
    (extra: string[]) => {
      const form = formRef.current;
      if (!form) return;
      const bad = ([...form.elements] as HTMLInputElement[]).filter((el) => el.willValidate && !el.validity.valid).map(fieldKey);
      const missing = [...new Set([...extra, ...bad])].filter(Boolean);
      if (missing.length) send(3, missing);
    },
    [send],
  );

  return { formRef, send, touch, pressSubmit };
}

function fieldKey(el: HTMLInputElement): string {
  if (el.id?.startsWith("pname-")) return "name";
  if (el.id?.startsWith("pgrade-")) return "grade";
  if (el.closest?.(".su-person") && el.type === "checkbox") return "care";
  if (el.name?.startsWith("q_")) return "question";
  return ["phone", "email", "socialName", "refundAck", "consent"].includes(el.name) ? el.name : "";
}

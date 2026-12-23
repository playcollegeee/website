"use client";

import { useEffect, useState } from "react";

// 活動報名頁的手機底部「我要報名」：報名表在很下面（約 2,400px），
// 手機上固定一條在底部，點了跳到報名表；報名表已經在畫面上時就收起來
export default function SignupJumpBar({ title, target = "form" }: { title: string; target?: string }) {
  const [hide, setHide] = useState(false);

  useEffect(() => {
    const el = document.getElementById(target);
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setHide(e.isIntersecting), { rootMargin: "0px 0px -30% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [target]);

  return (
    <div className={`su-jump${hide ? " off" : ""}`} aria-hidden={hide}>
      <span>{title}</span>
      <a href={`#${target}`} className="btn primary btn-sm btn-star" tabIndex={hide ? -1 : 0}>
        我要報名
      </a>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export type NavItem = { href: string; label: string; icon: string; badge?: number; also?: string[] };
export type NavGroup = { title: string; color?: string; items: NavItem[] };

const CLOSED_KEY = "pc_adm_closed"; // 使用者收起來的分類（存在這台電腦）

// 後台外框：桌機左側分類選單；手機上方一條列，按「選單」展開
export default function AdminNav({
  groups,
  me,
  logout,
}: {
  groups: NavGroup[];
  me: string;
  logout: React.ReactNode;
}) {
  const path = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const isOn = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  const all = groups.flatMap((g) => g.items);
  // 子頁有自己的選單項目時（例 /admin/expenses/review），上一層（/admin/expenses）不要一起亮
  const itemOn = (i: NavItem) =>
    (isOn(i.href) && !all.some((o) => o.href !== i.href && o.href.startsWith(i.href + "/") && path.startsWith(o.href))) ||
    !!i.also?.some((h) => path.startsWith(h));
  const current = groups.flatMap((g) => g.items).find(itemOn);
  // 分類可以收起來；目前所在頁面的分類一定展開
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    try { setClosed(JSON.parse(localStorage.getItem(CLOSED_KEY) || "[]")); } catch {}
  }, []);
  const toggle = (t: string) => {
    const next = closed.includes(t) ? closed.filter((x) => x !== t) : [...closed, t];
    setClosed(next);
    try { localStorage.setItem(CLOSED_KEY, JSON.stringify(next)); } catch {}
  };
  const totalBadge = groups.flatMap((g) => g.items).reduce((n, i) => n + (i.badge ?? 0), 0);

  // 換頁後自動收起手機選單
  useEffect(() => setOpen(false), [path]);

  return (
    <aside className={`adm-side ${open ? "open" : ""}`}>
      <div className="adm-side-top">
        <Link href="/admin" className="adm-brand">
          <img src="/brand/logo-icon.png" alt="" width={30} height={30} />
          <span>玩學院後台</span>
        </Link>
        <span className="adm-side-current" aria-hidden="true">{current?.label}</span>
        <button
          type="button"
          className="adm-menu-btn"
          aria-expanded={open}
          aria-controls="adm-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "✕ 關閉" : "☰ 選單"}
          {!open && totalBadge > 0 && <span className="badge">{totalBadge}</span>}
        </button>
      </div>

      <nav id="adm-menu" className="adm-menu" aria-label="後台選單">
        {groups.map((g) => {
          const here = g.items.some(itemOn);
          const shut = !here && closed.includes(g.title);
          const badges = g.items.reduce((n, i) => n + (i.badge ?? 0), 0);
          return (
          <div key={g.title} className={`adm-group c-${g.color ?? "gray"}${shut ? " shut" : ""}`}>
            <button type="button" className="adm-group-title" aria-expanded={!shut} onClick={() => !here && toggle(g.title)}>
              <span>{g.title}</span>
              {shut && badges > 0 && <span className="badge">{badges}</span>}
              {!here && <span className="adm-caret" aria-hidden="true">{shut ? "▸" : "▾"}</span>}
            </button>
            {!shut && g.items.map((i) => {
              const on = itemOn(i);
              return (
                <Link key={i.href} href={i.href} className={on ? "on" : ""} aria-current={on ? "page" : undefined}>
                  <span className="adm-ico" aria-hidden="true">{i.icon}</span>
                  <span className="adm-label">{i.label}</span>
                  {!!i.badge && <span className="badge" aria-label={`${i.badge} 筆待處理`}>{i.badge}</span>}
                </Link>
              );
            })}
          </div>
          );
        })}

        <div className="adm-group adm-me">
          <Link href="/admin/account" className={isOn("/admin/account") ? "on" : ""}>
            <span className="adm-ico" aria-hidden="true">👤</span>
            <span className="adm-label">{me}</span>
          </Link>
          <a href="/" target="_blank" rel="noopener">
            <span className="adm-ico" aria-hidden="true">🌐</span>
            <span className="adm-label">看官網 ↗</span>
          </a>
          {logout}
        </div>
      </nav>
    </aside>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { faqJsonLd, visibleFaq } from "@/lib/faq";
import { ldJson } from "@/lib/jsonLd";

export const metadata: Metadata = {
  title: "常見問題",
  description: "玩學院 Play Collegeee 常見問題：課程怎麼安排、孩子幾歲可以學、體驗工作坊、冬令營、地點與報名方式。",
  alternates: { canonical: "/faq" },
};

// 有期限的題目（例：冬令營早鳥）過期自動不顯示，所以每小時重新產生一次
export const revalidate = 3600;

export default function FaqPage() {
  const groups = visibleFaq();
  return (
    <section>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(faqJsonLd(groups)) }} />
      <div className="container prose">
        <p className="eyebrow">常見問題</p>
        <h1>家長最常問的問題</h1>
        <p className="lead">第一次認識玩學院？這裡整理了課程、工作坊、冬令營與報名的常見問題。找不到答案的話，歡迎直接問我們。</p>
        <nav className="faq-toc" aria-label="問題分類">
          {groups.map((g, i) => (
            <a key={g.title} href={`#faq-${i + 1}`}>{g.title}</a>
          ))}
        </nav>
        {groups.map((g, i) => (
          <div key={g.title} id={`faq-${i + 1}`} className="faq-group">
            <h2>{g.title}</h2>
            {g.items.map((it) => (
              <div key={it.q} className="faq-item">
                <h3>{it.q}</h3>
                <p>{it.a}</p>
                {it.link && (
                  <p className="faq-more">
                    <Link href={it.link.href}>{it.link.label} →</Link>
                  </p>
                )}
              </div>
            ))}
          </div>
        ))}
        <h2>還有其他問題？</h2>
        <p>
          <Link href="/contact" className="btn primary">課程諮詢與聯絡我們</Link>
        </p>
      </div>
    </section>
  );
}

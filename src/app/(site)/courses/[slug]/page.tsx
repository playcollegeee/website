import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import TrialCta from "@/components/TrialCta";
import { majors, site } from "@/lib/content";
import { commonFaq, getMajor, majorSlugs } from "@/lib/majorPages";
import { ldJson, orgRef, postalAddress } from "@/lib/jsonLd";

// 三大主修獨立介紹頁：/courses/lego、/courses/3d、/courses/art（2026-12-09，SEO 用）
// 內容在 src/lib/majorPages.ts，名稱、學習路徑、主照片沿用 content.ts 的 majors
const BASE = "https://playcollegeee.com";

export const dynamicParams = false;
export function generateStaticParams() {
  return majorSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = getMajor(slug);
  if (!d) return {};
  const { major, page } = d;
  // 分享預覽圖：public/og/major-{slug}.jpg（1200×630，主照片完整置中＋模糊底；主修照片是 WebP，LINE 等分享預覽不一定支援，所以另存 JPEG）
  return {
    title: page.seoTitle,
    description: page.seoDescription,
    alternates: { canonical: `/courses/${slug}` },
    openGraph: {
      title: `${major.name}｜${site.name}`,
      description: page.seoDescription,
      url: `/courses/${slug}`,
      siteName: `${site.name} ${site.nameEn}`,
      locale: "zh_TW",
      type: "website",
      images: [{ url: `/og/major-${slug}.jpg`, width: 1200, height: 630, alt: major.imageAlt ?? major.name }],
    },
  };
}

export default async function MajorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = getMajor(slug);
  if (!d) notFound();
  const { major: m, page, index } = d;
  const faq = [...page.faq, ...commonFaq];
  const others = majors.filter((o) => o.slug !== m.slug);
  const url = `${BASE}/courses/${m.slug}`;

  // 結構化資料：課程、麵包屑、常見問題（不放價格）
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Course",
      name: m.name,
      description: page.seoDescription,
      url,
      inLanguage: "zh-TW",
      image: m.image ? [`${BASE}${m.image}`] : undefined,
      teaches: m.topics,
      educationalLevel: m.path.map((p) => `${p.level}班`).join("、"),
      provider: { ...orgRef, address: postalAddress },
      hasCourseInstance: {
        "@type": "CourseInstance",
        courseMode: "Onsite",
        location: { "@type": "Place", name: `${site.name} ${site.nameEn}`, address: postalAddress },
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "首頁", item: `${BASE}/` },
        { "@type": "ListItem", position: 2, name: "課程介紹", item: `${BASE}/courses` },
        { "@type": "ListItem", position: 3, name: m.name, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  return (
    <div className={`mj mj-${m.color}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />

      {/* 首屏：左文右圖 */}
      <section className="page-top mj-top">
        <div className="container grid cols-2 mj-hero">
          <div>
            <nav className="mj-crumb" aria-label="目前位置">
              <Link href="/">首頁</Link> ／ <Link href="/courses">課程介紹</Link> ／ <span>{m.short}</span>
            </nav>
            <p className="eyebrow">三大主修之{["一", "二", "三"][index]}・{site.city}北屯 STEAM 教室</p>
            <h1>{m.name}</h1>
            <p className="lead">{page.hero}</p>
            <p className="mj-tags">
              <span className={`tag tag-${m.color}`}>適合：{m.from}</span>
              <span className="tag">台中市北屯區</span>
              <span className="tag">一期一選，可續讀或更換</span>
            </p>
            <div className="btn-row">
              <TrialCta />
              <Link href="#path" className="btn">看學習路徑</Link>
            </div>
          </div>
          {m.image && (
            <Image
              className="mj-hero-img"
              src={m.image}
              alt={m.imageAlt ?? `${m.short}作品範例`}
              width={m.imageW ?? 640}
              height={m.imageH ?? 478}
              sizes="(max-width: 860px) 100vw, 520px"
              priority
            />
          )}
        </div>
      </section>

      {/* 適合這樣的孩子 */}
      <section>
        <div className="container">
          <div className="section-head">
            <h2>適合這樣的孩子</h2>
          </div>
          <div className="grid cols-3">
            {page.forWho.map((f) => (
              <div key={f.title} className={`card bar-${m.color}`}>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 會學到什麼 */}
      <section className="bg-yellow">
        <div className="container">
          <div className="section-head">
            <h2>會學到什麼</h2>
            <p className="lead">每一期都有作品與學習紀錄，看得見孩子的成長。</p>
          </div>
          <ul className="mj-topics">
            {m.topics.map((t, i) => (
              <li key={t}>
                <span className="mj-num">{i + 1}</span>
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 各階段的學習路徑 */}
      <section id="path">
        <div className="container">
          <div className="section-head">
            <h2>各階段的學習路徑</h2>
            <p className="lead">玩學院以年級分成五個階段，{m.short}從{m.from.replace(/起$/, "")}開始，一路往上銜接。</p>
          </div>
          <ol className="mj-path">
            {m.path.map((p) => (
              <li key={p.level} className={`card bar-${m.color}`}>
                <h3>{p.level}班</h3>
                <p>{p.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 作品與上課照片 */}
      {page.photos.length > 0 && (
        <section className="bg-green">
          <div className="container">
            <div className="section-head">
              <h2>上課與作品</h2>
            </div>
            <div className={`mj-photos${page.photos.length % 3 === 0 && page.photos.length % 4 !== 0 ? " cols3" : ""}`}>
              {page.photos.map((p) => (
                <figure key={p.src}>
                  <Image src={p.src} alt={p.alt} width={p.w} height={p.h} sizes="(max-width: 860px) 50vw, 280px" />
                  <figcaption>{p.alt}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 先來體驗：工作坊、營隊（2026-12-15 SEO） */}
      {page.tryFirst && page.tryFirst.length > 0 && (
        <section className="bg-yellow">
          <div className="container">
            <div className="section-head">
              <h2>想先體驗看看？</h2>
              <p className="lead">還沒決定報主修，可以先從一次工作坊或寒暑假營隊開始。</p>
            </div>
            <div className="grid cols-2">
              {page.tryFirst.map((t) => (
                <Link key={t.href} href={t.href} className={`card bar-${m.color} mj-other`}>
                  <div>
                    <h3>{t.title}</h3>
                    <p>{t.text}</p>
                    <span className="mj-more">看{t.title} →</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 常見問題 */}
      <section>
        <div className="container">
          <div className="section-head">
            <h2>常見問題</h2>
          </div>
          <div className="cp-faq mj-faq">
            {faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          <div className="btn-row">
            <TrialCta />
            {site.line && (
              <a href={site.line} className="btn line" target="_blank" rel="noopener noreferrer">LINE 詢問</a>
            )}
          </div>
        </div>
      </section>

      {/* 其他主修 */}
      <section className="bg-blue">
        <div className="container">
          <div className="section-head">
            <h2>其他主修</h2>
            <p className="lead">還不確定？也可以先從探索選修或近期的活動、工作坊開始。</p>
          </div>
          <div className="grid cols-2">
            {others.map((o) => (
              <Link key={o.slug} href={`/courses/${o.slug}`} className={`card bar-${o.color} mj-other`}>
                {o.image && (
                  <Image src={o.image} alt="" width={o.imageW ?? 640} height={o.imageH ?? 478} sizes="(max-width: 860px) 100vw, 160px" />
                )}
                <div>
                  <h3>{o.name}</h3>
                  <p>{o.intro}</p>
                  <span className="mj-more">看{o.short}介紹 →</span>
                </div>
              </Link>
            ))}
          </div>
          <div className="btn-row">
            <Link href="/courses" className="btn">回課程介紹</Link>
            <Link href="/workshops" className="btn">看近期活動</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

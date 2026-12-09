import type { Metadata } from "next";
import PhotoBackdrop from "@/components/PhotoBackdrop";
import { pageBackdrops } from "@/lib/content";
import Image from "next/image";
import Link from "next/link";
import TrialCta from "@/components/TrialCta";
import StackingLevels from "@/components/StackingLevels";
import { majors } from "@/lib/content";

export const metadata: Metadata = {
  title: "課程介紹",
  description: "台中北屯兒童才藝與 STEAM 課程：玩學院五階段分班與三大主修：LEGO 積木建構與機器人、3D 列印與造物、美學教育與視覺創作，以及探索選修。",
  alternates: { canonical: "/courses" },
};

export default function CoursesPage() {
  return (
    <>
      {/* 最上面：刷淡的背景照片輪播（PhotoBackdrop） */}
      <section className="page-top has-backdrop">
        <PhotoBackdrop photos={pageBackdrops.courses} />
        <div className="container">
          <p className="eyebrow">課程介紹</p>
          <h1>先探索，再找到想深入的領域</h1>
          <p className="lead">
            玩學院以年級分成五個階段，每個階段有三大主修可以選。主修一期一選，期末可以續讀或更換；還不確定的孩子，可以先從探索選修開始。
          </p>
        </div>
      </section>

      <section className="bg-yellow">
        <div className="container">
          <div className="section-head">
            <h2>五階段分班</h2>
            <p className="lead">年級是主要依據，實際難度會依孩子的先備能力調整。</p>
          </div>
          <StackingLevels />
        </div>
      </section>

      {majors.map((m, i) => (
        <section key={m.slug} id={m.slug} className={i % 2 === 1 ? "bg-green" : undefined}>
          <div className="container grid cols-2" style={{ alignItems: "start" }}>
            <div>
              <p className="eyebrow">主修 {i + 1}・{m.from}</p>
              <h2>{m.name}</h2>
              <p className="lead">{m.intro}</p>
              <p style={{ margin: "8px 0 0" }}>
                <Link href={`/courses/${m.slug}`} className="btn">看{m.short}完整介紹 →</Link>
              </p>
              {m.image && (
                <Image
                  src={m.image}
                  alt={m.imageAlt ?? `${m.short}作品範例`}
                  width={m.imageW ?? 640}
                  height={m.imageH ?? 478}
                  sizes="(max-width: 860px) 100vw, 420px"
                  style={{ width: "100%", maxWidth: 420, marginTop: 16, borderRadius: 16 }}
                />
              )}
            </div>
            <div className={`card bar-${m.color}`}>
              <h3>會學到什麼</h3>
              <ul>
                {m.topics.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <h3 style={{ marginTop: 20 }}>各階段的學習路徑</h3>
              <table className="path">
                <thead>
                  <tr>
                    <th scope="col">階段</th>
                    <th scope="col">學習重點</th>
                  </tr>
                </thead>
                <tbody>
                  {m.path.map((p) => (
                    <tr key={p.level}>
                      <td>{p.level}班</td>
                      <td>{p.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ))}

      <section className="bg-blue">
        <div className="container">
          <h2>探索選修</h2>
          <p className="lead">
            麥塊程式、Arduino 互動科技、科學實驗、節慶主題、外師工作坊……用點數報名單堂體驗，不必先買一整期，找到興趣再決定主修。
          </p>
          <p className="hint">開課主題與點數依每月公告為準。</p>
          <div className="btn-row">
            <Link href="/workshops" className="btn">
              看近期活動
            </Link>
            <TrialCta />
          </div>
        </div>
      </section>
    </>
  );
}

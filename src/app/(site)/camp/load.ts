// 冬夏令營頁面：組出官網要的資料（/camp 與 /camp/[slug] 共用）
import type { Metadata } from "next";
import { cache } from "react";
import { loadPrograms, toCard, todayTw, type CampCard, type CampSeason } from "@/lib/camps";
import { site } from "@/lib/content";
import { campSeoText } from "@/lib/seo";

// 同一次請求裡（搜尋標題 generateMetadata 和頁面本身）只查一次資料庫
const publishedPrograms = cache((seasonId: string) => loadPrograms(seasonId, true).catch(() => []));

export async function cardsOf(s: CampSeason): Promise<CampCard[]> {
  const today = todayTw();
  const bundles = await publishedPrograms(s.id);
  return bundles.map((b, i) => toCard(b, i, today));
}

// 營隊頁的搜尋標題與描述（2026-12-15 SEO）：搜尋用「2027 台中兒童冬令營｜3D 列印 STEAM 寒假營隊」，分享預覽維持季別名稱
export function campMetadata(s: CampSeason, cards: CampCard[], canonical: string): Metadata {
  const { title, description } = campSeoText(s, cards);
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title: `${s.title}｜${site.name}`,
      description: s.headline || description,
      url: canonical,
      siteName: `${site.name} ${site.nameEn}`,
      locale: "zh_TW",
      type: "website",
    },
  };
}

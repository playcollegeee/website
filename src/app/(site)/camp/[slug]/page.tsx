import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CampView from "@/components/camp/CampView";
import { getCurrentSeason, getSeasonBySlug } from "@/lib/camps";
import { getStaff } from "@/lib/staff";
import { campMetadata, cardsOf } from "../load";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await getSeasonBySlug(slug);
  if (!s) return { title: "冬夏令營" };
  if (s.status !== "published") return { title: s.title, robots: { index: false, follow: false } };
  // 目前這一季和 /camp 是同一頁：canonical 指向 /camp，搜尋引擎不會當成兩頁重複內容（2026-12-15 SEO）
  const current = await getCurrentSeason().catch(() => null);
  return campMetadata(s, await cardsOf(s), current?.id === s.id ? "/camp" : `/camp/${s.slug}`);
}

// 官網：指定的一季（草稿只有登入的老師可以預覽）
export default async function CampSeasonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await getSeasonBySlug(slug);
  if (!s) notFound();
  const preview = s.status !== "published";
  if (preview && !(await getStaff())) notFound();
  return <CampView season={s} cards={await cardsOf(s)} preview={preview} />;
}

// 給 Google 看的結構化資料（JSON-LD）：機構、網站名稱、活動。只放官網已經公開的資訊
import { site } from "./content";
import type { RunBundle } from "./events";
import { plainText, runTitle } from "./eventTypes";
import type { Theme } from "./eventTypes";
import type { CampCard, CampSeason } from "./campTypes";

const BASE = "https://playcollegeee.com";

export const orgRef = { "@type": "EducationalOrganization", name: `${site.name} ${site.nameEn}`, url: BASE };

export const postalAddress = {
  "@type": "PostalAddress",
  addressCountry: "TW",
  addressRegion: site.address.region,
  addressLocality: site.address.locality,
  streetAddress: site.address.street,
  postalCode: site.address.postal,
};

// 網站名稱：讓 Google 搜尋結果上方顯示「玩學院」而不是網址
export const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: site.name,
  alternateName: [`${site.name} ${site.nameEn}`, site.nameEn],
  url: `${BASE}/`,
  inLanguage: "zh-TW",
};

/** 活動報名頁：每個場次一筆 Event，Google 可能在搜尋「台中 工作坊」之類時顯示成活動資訊 */
// opts：營隊報名頁用（網址改成營隊報名頁、名稱加上季別）
export function runEventsJsonLd(b: RunBundle, opts: { url?: string; name?: string } = {}): object[] {
  const { run, theme } = b;
  const name = opts.name || runTitle(run, theme);
  const url = opts.url ? `${BASE}${opts.url}` : `${BASE}/signup/${run.id}`;
  // 連續的表情符號（例如主題介紹裡當分隔線的一排 🔧）不放進給 Google 的描述
  const description = plainText(run.intro || theme.summary).replace(/(\p{Extended_Pictographic}\uFE0F?\s*){3,}/gu, "").trim().slice(0, 300) || undefined;
  const image = [run.cover_url || theme.cover_url].filter(Boolean);
  const prices = run.prices.filter((p) => !p.returning_only && p.amount > 0);
  return b.slots
    .filter((s) => s.state !== "cancelled" && s.times.length > 0)
    .map((s) => {
      const times = [...s.times].sort((a, c) => a.start.localeCompare(c.start));
      const ended = new Date(times[times.length - 1].end || times[times.length - 1].start).getTime() < Date.now();
      const soldOut = s.left <= 0 && !s.waitlist;
      return {
        "@context": "https://schema.org",
        "@type": "Event",
        name: b.slots.length > 1 ? `${name}（${s.label}）` : name,
        description,
        image: image.length ? image : undefined,
        startDate: times[0].start,
        endDate: times[times.length - 1].end || undefined,
        eventStatus: "https://schema.org/EventScheduled",
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        location: s.venue || s.address
          ? { "@type": "Place", name: s.venue || s.address, address: s.address || [s.area, s.venue].filter(Boolean).join("") }
          : { "@type": "Place", name: `${site.name} ${site.nameEn}`, address: postalAddress },
        organizer: orgRef,
        performer: orgRef,
        url,
        offers: prices.length
          ? prices.map((p) => ({
              "@type": "Offer",
              name: p.label,
              price: p.amount,
              priceCurrency: "TWD",
              url,
              validFrom: run.created_at,
              availability: `https://schema.org/${ended || run.status !== "open" ? "Discontinued" : soldOut ? "SoldOut" : "InStock"}`,
            }))
          : undefined,
      };
    });
}

/** 麵包屑：搜尋結果的網址列會顯示成「玩學院 › 活動與工作坊 › …」 */
export function breadcrumbJsonLd(items: { name: string; path: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, item: `${BASE}${x.path}` })),
  };
}

/** 工作坊主題頁：一筆 Course（不放價格；價格只在報名頁的 Event） */
export function themeCourseJsonLd(theme: Theme, description: string): object {
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: theme.title,
    description,
    url: `${BASE}/workshops/${theme.slug}`,
    inLanguage: "zh-TW",
    image: theme.cover_url ? [theme.cover_url.startsWith("/") ? `${BASE}${theme.cover_url}` : theme.cover_url] : undefined,
    educationalLevel: theme.audience_text || undefined,
    provider: { ...orgRef, address: postalAddress },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "Onsite",
      courseWorkload: theme.duration_text || undefined,
      location: { "@type": "Place", name: `${site.name} ${site.nameEn}`, address: postalAddress },
    },
  };
}

/** 冬夏令營頁：每個營隊一筆 Event（多天的活動）。營隊頁不顯示價格（2026-11-15 使用者決定），所以這裡也不放；價格在營隊報名頁的 Event */
export function campEventsJsonLd(s: CampSeason, cards: CampCard[]): object[] {
  return cards
    .filter((c) => c.days.length > 0)
    .map((c) => {
      // 時間取自卡片上的「每天 9:30–16:00」，台灣時間
      const m = c.time_text.match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/);
      const hm = (h?: string, mi?: string) => (h ? `T${h.padStart(2, "0")}:${mi}:00+08:00` : "");
      const url = `${BASE}${c.signup_href ?? `/camp/${s.slug}`}`;
      const image = [c.poster?.url || c.cover_url].filter(Boolean);
      return {
        "@context": "https://schema.org",
        "@type": "Event",
        name: `${s.title}｜${c.title}`,
        description: [c.tagline, c.takeaway && `帶回作品：${c.takeaway}`, c.grade_text && `適合${c.grade_text}`]
          .filter(Boolean)
          .map((x) => String(x).trim().replace(/[。！!]+$/, ""))
          .join("。") || undefined,
        image: image.length ? image : undefined,
        startDate: `${c.days[0]}${hm(m?.[1], m?.[2])}`,
        endDate: `${c.days[c.days.length - 1]}${hm(m?.[3], m?.[4])}`,
        eventStatus: "https://schema.org/EventScheduled",
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        location: { "@type": "Place", name: `${site.name} ${site.nameEn}`, address: postalAddress },
        organizer: orgRef,
        performer: orgRef,
        url,
      };
    });
}

/** 把結構化資料安全地放進 <script>（避免 </script> 斷掉） */
export const ldJson = (data: object | object[]) => JSON.stringify(data).replace(/</g, "\\u003c");

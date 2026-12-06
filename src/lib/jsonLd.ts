// 給 Google 看的結構化資料（JSON-LD）：機構、網站名稱、活動。只放官網已經公開的資訊
import { site } from "./content";
import type { RunBundle } from "./events";
import { plainText, runTitle } from "./eventTypes";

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
export function runEventsJsonLd(b: RunBundle): object[] {
  const { run, theme } = b;
  const name = runTitle(run, theme);
  const url = `${BASE}/signup/${run.id}`;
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

/** 把結構化資料安全地放進 <script>（避免 </script> 斷掉） */
export const ldJson = (data: object | object[]) => JSON.stringify(data).replace(/</g, "\\u003c");

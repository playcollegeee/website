// 搜尋引擎用的標題與描述（2026-12-15，SEO 第二批）
// 原則：只用頁面上已經公開的資訊（主題介紹、對象、時間長度、營隊日期），不寫價格、不自己編內容
import { plainText } from "./eventTypes";
import type { Theme } from "./events";
import type { CampCard, CampSeason } from "./campTypes";
import { SEASON_LABEL, earlyActive, fmtMd } from "./campTypes";

/** 把後台的介紹文字整理成搜尋結果的描述：去掉 Markdown、一排表情符號與多餘空白，在句號處截斷（不從句子中間切） */
export function cleanText(text: string | null | undefined, max = 120): string {
  const t = plainText(text ?? "")
    .replace(/(\p{Extended_Pictographic}️?\s*){3,}/gu, "")
    .replace(/[【】]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(...["。", "！", "？", "!", "?", "~"].map((c) => cut.lastIndexOf(c)));
  return end >= max * 0.4 ? cut.slice(0, end + 1) : `${cut.replace(/[，、,\s]+$/, "")}…`;
}

// 主要工作坊主題的搜尋標題與描述（文字取自後台主題的介紹、對象、時間長度；後台改了內容這裡要跟著改）
const themeSeo: Record<string, { title: string; description: string }> = {
  "3d-intro": {
    title: "3D造物體驗工作坊｜台中兒童 3D 列印體驗課",
    description:
      "專為初學者設計的 3D 列印體驗課：約 3 小時，從設計到列印完整走一次，完成一個屬於自己的 3D 列印作品。國小三年級以上，大人小孩都能參加，費用含 3D 列印耗材與教材。台中北屯 玩學院 Play Collegeee。",
  },
  "rc-car": {
    title: "飆速遙控計畫｜台中兒童 3D 列印遙控車工作坊",
    description:
      "三個週日共 15 小時，從車體設計、3D 列印到組裝馬達與遙控器，親手打造一台專屬遙控車，最後來場競速對戰。國小三年級以上。台中北屯 玩學院 Play Collegeee 3D 造物工作坊。",
  },
  "mini-city": {
    title: "我的微縮城市計畫｜台中兒童 3D 建模與列印工作坊",
    description:
      "連續 5 天上午，從觀察城市、畫草圖開始，用 3D 建模設計建築與街道，再列印、上色、組合成一座自己的微縮城市。國小三年級以上。台中北屯 玩學院 Play Collegeee。",
  },
};

/** 工作坊主題頁的搜尋標題與描述：有寫好的用寫好的，其他用主題資料組（標題加上「台中」與對象） */
export function themeSeoText(theme: Theme): { title: string; description: string } {
  const fixed = themeSeo[theme.slug];
  if (fixed) return fixed;
  const kids = (theme.grade_max ?? 99) <= 0 ? "台中親子・幼兒工作坊" : "台中兒童工作坊";
  const facts = [theme.audience_text && `適合：${theme.audience_text}`, theme.duration_text && `時間：${theme.duration_text}`].filter(Boolean).join("；");
  const intro = cleanText(theme.summary, 90);
  return {
    title: `${theme.title}｜${kids}`,
    description: [intro, facts && `${facts}。`, "台中北屯 玩學院 Play Collegeee。"].filter(Boolean).join(" "),
  };
}

/** 主題所屬系列對應的主修介紹頁（給「想長期學」的連結）：系列名稱有 3D 就連 3D 主修、有樂高就連樂高主修 */
export function majorOfSeries(seriesTitle: string | null | undefined): { href: string; label: string } | null {
  const t = seriesTitle ?? "";
  if (/3D/i.test(t)) return { href: "/courses/3d", label: "3D 列印與造物主修" };
  if (/樂高|LEGO/i.test(t)) return { href: "/courses/lego", label: "LEGO 積木建構與機器人主修" };
  return null;
}

/** 冬夏令營的搜尋標題與描述：年份＋台中兒童冬令營＋營隊主題（從各營隊的主修組出來）＋各營隊名稱、年級、早鳥 */
export function campSeoText(s: CampSeason, cards: CampCard[]): { title: string; description: string } {
  const label = SEASON_LABEL[s.season];
  const holiday = s.season === "winter" ? "寒假" : "暑假";
  const subjects = [
    cards.some((c) => c.major === "3d") && "3D 列印",
    cards.some((c) => c.major === "lego") && "LEGO 樂高",
    cards.some((c) => c.major === "art") && "美術",
  ].filter(Boolean) as string[];
  const title = `${s.year} 台中兒童${label}｜${subjects.length ? `${subjects.join("・")} ` : ""}STEAM ${holiday}營隊`;
  const grades = [...new Set(cards.map((c) => c.grade_text).filter(Boolean))];
  const names = cards.map((c) => `「${c.title}」`).join("");
  const when = [grades.length === 1 && `適合${grades[0]}`, cards[0]?.time_text && `${cards[0].time_text} 全天`, "小班上課"]
    .filter(Boolean)
    .join("，");
  // 搜尋結果只顯示前面約 80–100 字，所以先講「台中北屯＋冬令營＋營隊名稱」，標語（headline）留給分享預覽
  const parts = [
    cards.length > 0
      ? `台中北屯 玩學院 ${s.year} 兒童${label}共 ${cards.length} 個營隊：${names}，從設計、動手做到帶回自己的作品。`
      : s.headline && `${s.headline.replace(/[。！!]+$/, "")}！`,
    `${when}。`,
    earlyActive(s.early_until) && s.early_until && `${fmtMd(s.early_until)}前報名享早鳥優惠。`,
  ].filter(Boolean) as string[];
  return { title, description: parts.join("") };
}

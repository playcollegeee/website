// 官網「常見問題」頁的題目（2026-12-16 上線，文案來源：claude.ai Doc「玩學院官網 常見問題（FAQ）文案」，阿智老師確認）
// 頁面文字與 FAQPage 結構化資料共用這份，改題目只改這裡。
// 原則：主修課價格與點數不出現；工作坊、冬令營價格一律寫「以報名頁為準」；不寫合作單位名稱；立案核准前不寫「立案」「補習班」。
// until：過了這天（台灣時間當天結束）自動不顯示，用在有期限的營隊題目。

export type FaqItem = {
  q: string;
  a: string;
  link?: { href: string; label: string };
  until?: string; // YYYY-MM-DD
};

export type FaqGroup = { title: string; items: FaqItem[] };

export const faqGroups: FaqGroup[] = [
  {
    title: "認識玩學院",
    items: [
      {
        q: "玩學院 Play Collegeee 是什麼樣的地方？",
        a: "玩學院是位在台中北屯的兒童 STEAM 探索教室，有 LEGO 積木建構與機器人、3D 列印與造物、美學教育與視覺創作三大主修。我們相信孩子在玩的過程中最能學會思考與創造，每堂課都讓孩子把一個想法，親手做成真的作品。",
        link: { href: "/about", label: "認識玩學院" },
      },
      {
        q: "「Play Collegeee」這個名字是什麼意思？",
        a: "Collegeee 取自 college（大學），我們希望孩子在這裡像上大學一樣，自己選主修、自己探索興趣。",
      },
      {
        q: "課程怎麼安排？",
        a: "依成長階段分為玩寶、玩童、玩樂、玩創、玩家五個階段。每一期選一個主修專心學，下一期可以繼續或換主修；另外還有探索選修，讓孩子試試不同領域。",
        link: { href: "/courses", label: "看課程介紹" },
      },
      {
        q: "一期上多久？",
        a: "一期 12 堂，每週上 1 堂，每堂 90 分鐘（玩寶班每堂 60 分鐘）。",
      },
    ],
  },
  {
    title: "對象與程度",
    items: [
      {
        q: "孩子幾歲可以開始學？",
        a: "從幼兒園到國高中都有對應的班級：玩寶（幼幼班～大班）、玩童（小一～小二）、玩樂（小三～小五）、玩創（小六～國二）、玩家（國三以上）。不確定適合哪一班，可以先在首頁回答兩個問題，系統會幫你配對。",
        link: { href: "/#quiz", label: "回答兩個問題找班級" },
      },
      {
        q: "完全沒有經驗可以參加嗎？",
        a: "可以。所有課程都從零開始帶，體驗工作坊更是專為「完全沒有經驗」的初學者設計。",
      },
      {
        q: "3D 列印對小孩會不會太難？",
        a: "我們用孩子能懂的步驟教 3D 建模，國小三年級以上就能在一堂課內設計出自己的作品。重點不是軟體操作，而是讓孩子練習把想法畫出來、做出來。",
      },
      {
        q: "樂高機器人和 3D 列印差在哪裡？怎麼選？",
        a: "樂高機器人重在結構、機構與程式邏輯，適合喜歡組裝、喜歡讓東西動起來的孩子。3D 列印重在空間想像與設計，適合喜歡畫畫、想做出屬於自己物品的孩子。一期一選，下一期也可以換，不用一次就決定。",
      },
      {
        q: "大人可以參加嗎？",
        a: "可以。體驗工作坊歡迎大人小孩一起來，也常有大人自己報名。成人班正在規劃中，開班時會在粉專公告。",
      },
    ],
  },
  {
    title: "體驗工作坊",
    items: [
      {
        q: "想先試試看，有體驗課嗎？",
        a: "有。我們不定期舉辦 3D 造物體驗工作坊，一次約 3 小時，當天就能帶回自己設計的作品。場次與價格以官網報名頁為準。",
        link: { href: "/workshops", label: "看活動與工作坊" },
      },
      {
        q: "工作坊會做出什麼？",
        a: "每一場的成品不同，例如自己設計的 3D 列印冰箱磁鐵貼。從設計到列印都是孩子自己動手完成。",
      },
      {
        q: "需要自備什麼？",
        a: "請自備筆電。其他材料與設備都由玩學院準備。",
      },
    ],
  },
  {
    title: "冬令營",
    items: [
      {
        q: "2027 冬令營有哪些主題？",
        a: "2027 冬令營共三梯：光劍覺醒計畫、桌遊設計大師、機關公仔研究所，適合國小三年級以上。",
        link: { href: "/camp", label: "看冬令營" },
        until: "2027-02-28",
      },
      {
        q: "冬令營有早鳥優惠嗎？",
        a: "有，早鳥截止到 12/25。優惠內容與價格以報名頁為準。",
        link: { href: "/camp", label: "看冬令營" },
        until: "2026-12-25",
      },
    ],
  },
  {
    title: "地點與聯絡",
    items: [
      {
        q: "玩學院在哪裡？",
        a: "台中市北屯區四平路238巷15號（太府天寶B區）。",
      },
      {
        q: "到了社區要怎麼找到玩學院？",
        a: "從太府天寶社區大門進來後，最左手邊就是玩學院。不確定的話，歡迎私訊玩學院 Facebook 或 Instagram 詢問。",
      },
      {
        q: "怎麼聯絡玩學院？",
        a: "可以寫信到 playcollegeee@gmail.com、在官網填寫課程諮詢表單，或私訊玩學院 Facebook、Instagram。也可以加入玩學院 LINE 官方帳號（ID：@936oxxna）。",
        link: { href: "/contact", label: "填寫課程諮詢表單" },
      },
      {
        q: "學校或單位可以邀請玩學院去上課嗎？",
        a: "可以。我們把動手做的課帶進校園與活動現場，請在官網填寫「洽詢合作」表單，我們會盡快與你聯繫。",
        link: { href: "/contact?type=school", label: "填寫合作洽詢" },
      },
    ],
  },
  {
    title: "報名與付款",
    items: [
      {
        q: "怎麼報名、怎麼付款？",
        a: "在官網活動頁點「立即報名」填寫資料，再依頁面上的帳號匯款，並填入匯款帳號末五碼。我們對帳完成後會通知你報名成功。",
      },
    ],
  },
];

/** 今天（台灣時間）還要顯示的題目；沒有題目的分類整個拿掉 */
export function visibleFaq(now = new Date()): FaqGroup[] {
  const today = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  return faqGroups
    .map((g) => ({ ...g, items: g.items.filter((it) => !it.until || today <= it.until) }))
    .filter((g) => g.items.length > 0);
}

/** FAQPage 結構化資料：和頁面上顯示的題目一致 */
export function faqJsonLd(groups: FaqGroup[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap((g) =>
      g.items.map((it) => ({ "@type": "Question", name: it.q, acceptedAnswer: { "@type": "Answer", text: it.a } })),
    ),
  };
}

# 玩學院整合系統：給 Claude 的專案說明

每次開新對話接手這個專案時，先讀這份檔案。各功能的細節（資料表、檔案位置、使用者決定、踩過的雷）在 `docs/功能說明.md`，改到哪個功能就先讀那一段。

## 語言：一律繁體中文（台灣用語）

- 給使用者看的文字、程式碼註解、commit 訊息、PR 標題與內容、網站與後台畫面文字都用繁體中文；只有程式碼本身、網址、產品與服務名稱、品牌英文名 Play Collegeee 保留英文
- 不可出現簡體字與中國大陸用語（軟件→軟體、數據庫→資料庫、用戶→使用者、項目→專案、視頻→影片、默認→預設、信息→資訊、鏈接→連結、登錄→登入、質量→品質）
- 標點用全形，引號用「」；日期用西元（2026-12-01 或 12/1），時間用台灣時間

## 這是什麼

至聖文教事業有限公司旗下「玩學院 Play Collegeee」（台中兒童 STEAM 教室，創辦人阿智老師）的官網，之後會擴充成整合系統：
官網、簽到（NFC／QR 卡）、課程報名與點數金流、課程教案庫、學生資料庫與遊戲角色養成、AI Agent 行政自動化。

- 開發藍圖：以 claude.ai 專案文件「玩學院系統開發_開發藍圖」v0.3 為準（舊版 v0.1：https://claude.ai/artifact/AuHQqrUHG8Tyy8w7wzqUwT）；角色養成、教案庫各有專案文件
- 正式網址：https://playcollegeee.com（www 會 308 轉到主網域）
- 預覽網址：https://website-psi-amber-10.vercel.app

## 帳號與服務（開發需要的部分；完整帳號資訊在使用者電腦的 `專案文件\玩學院系統開發_現況總整理.md`）

| 服務 | 位置 | 備註 |
| --- | --- | --- |
| GitHub | 組織 `playcollegeee`，程式庫 `playcollegeee/website`（公開） | 後台、教案等敏感程式建議另開私人程式庫 |
| Vercel | 團隊 `playcollegeee`，專案 `website` | 推到 `main` 自動部署 |
| Supabase | 專案 ref `vwldlojnnkttwoawlbog`（孟買） | `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY` 只放在 Vercel |
| 網域 | playcollegeee.com | Nameserver 是 Vercel，DNS 紀錄在 Vercel 團隊 Domains 頁管理（含 MX、mail A、SPF TXT） |
| Claude API | 工作區 `website` | `ANTHROPIC_API_KEY` 在 Vercel |
| 官方 LINE | @936oxxna，Messaging API | `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN` 在 Vercel；只擬草稿、不自動回覆，見 `docs/功能說明.md`「官方 LINE 家長訊息」 |
| OpenAI API | 會議錄音轉文字用 | `OPENAI_API_KEY` 在 Vercel（Production＋Preview） |
| 對外信箱 | playcollegeee@gmail.com | FB、IG 連結在 `src/lib/content.ts` |

## 已確認的品牌與課程制度（不可自行更改）

- 五階段分班：玩寶（幼幼～大班）、玩童（小一～二）、玩樂（小三～五）、玩創（小六～國二）、玩家（國三以上）
- 三大主修：LEGO 積木建構與機器人、3D 列印與造物（小三以上）、美學教育與視覺創作；一期一選，期末可續讀或更換
- 探索選修用統一點數制（1 點 = NT$100 為初步，未定案）；主修按期收費，不用點數
- 品牌色：黃 #FBC20F、綠 #5CBEAA、紅 #EA5754、藍 #5098D2
- 價格、堂數、人數上限都還是初步試算，網站上不要公開未定案的價格
- 合作單位名單暫不公開

## 技術

- Next.js 16（App Router）＋ TypeScript，純 CSS（`src/app/globals.css`），沒有 Tailwind
- 所有動畫都要尊重 `prefers-reduced-motion`
- 資安（2026-11-06）：`next.config.ts` 有 CSP／Permissions-Policy／COOP（新增外部服務要把網域加進 CSP；定位只開給本站線上打卡）；公開表單、登入、讀卡站用 `src/lib/rateLimit.ts` 的 `allow()` 做次數限制（`rate_limits` 表，migration 0006，表不存在時放行）；`/api/health` 給監控用；`.github/workflows/uptime.yml` 每 30 分鐘監控、失敗開 Issue；`.github/dependabot.yml` 每週檢查套件。詳見專案文件「玩學院系統開發_資安與維運計畫」
- 後台選單（2026-11-29 重新分類）：`src/app/admin/layout.tsx` 的 `groups` 分六類：每天上課／學生與家長／課程與教學（開班、教案庫、課程規劃與會議）＋管理員才看得到的 活動與營隊報名／官網（詢問、公告與區塊開關、活動卡片、照片）／系統設定。每類有品牌色小方塊（`color`），點分類標題可收起（存 localStorage `pc_adm_closed`，所在頁面的分類一定展開，收起時顯示待處理數）；`also` 讓子頁（例 `/admin/meetings`）也亮起對應項目。`AdminNav.tsx` 桌機側邊欄、手機「☰ 選單」；新頁面要放進分類，一類不要超過 4 項
- 頁面分組：官網各頁在 `src/app/(site)/`（有頁首頁尾）；後台 `src/app/admin/`、登入 `src/app/login/`、讀卡站 `src/app/kiosk/` 不套官網外框
- 老師登入：每位老師一個帳號，帳密交給 Supabase Auth 驗證（`/auth/v1/token`，用 fetch 呼叫，沒有裝 supabase-js），成功後發自簽 cookie `pc_staff`（`src/lib/session.ts`，HMAC 金鑰由 service key 推導，12 小時；勾「保持登入」30 天）。`src/proxy.ts` 擋 `/admin`；每個頁面與 server action 開頭都要呼叫 `requireStaff()`（管理員限定用 `requireStaff(true)`），它會回資料庫確認老師仍在職。老師資料在 `teachers` 表，用 `email` 對應登入帳號
- 後台可「加到手機主畫面」當 App（PWA，2026-12-18）：manifest、sw.js 只掛在後台與登入頁，sw.js 不快取後台資料；手機推播用 `src/lib/push.ts` 的 `notifyTeachers()`（新的通知事件也用它）；細節見 `docs/功能說明.md`「後台手機 App」
- 卡片建議 13.56 MHz NTAG213／215；卡號統一去冒號轉大寫（`normalizeUid` 與 SQL 規則一致）
- 伺服器地區：`vercel.json` 的 `regions` 設為 `bom1`（孟買），必須和 Supabase 同地區，否則每次查資料都要繞地球；搬資料庫時一起改
- 刪除等需要確認的動作一律用 `admin/ConfirmButton.tsx`（頁面上「確定／取消」），不要用 `window.confirm`：Claude 內建瀏覽器不會跳出確認視窗，按了等於取消（2026-11-07 使用者回報刪除按不下去，PR #18）
- 後台即時回饋：點名用 `sessions/RollButtons.tsx`、詢問狀態用 `leads/LeadStatusForm.tsx`（useOptimistic）；`admin/PendingFeedback.tsx` 讓所有表單送出時按鈕顯示處理中；`admin/loading.tsx` 換頁動畫；`audit()` 用 `after()` 在回應後寫入
- Supabase 呼叫統一用 `src/lib/supabase.ts`（`sbGet`、`sbInsert`、`sbPatch`、`sbRpc`、`audit`）；每次寫入都呼叫 `audit()` 寫操作紀錄
- SEO 與分享預覽圖（2026-11-21，PR #40）：每頁 metadata 都要有 `alternates.canonical`（新頁面記得加）；首頁有機構結構化資料 `orgJsonLd`（地址在 `content.ts` 的 `site.address`）；`src/app/favicon.ico`、`apple-icon.png`；`sitemap.ts` 會自動列工作坊主題頁，冬夏令營有公開季別才列；`/camp` 沒有季別時 noindex。報名頁 `/signup/[id]` 與主題頁 `/workshops/[slug]` 的 `opengraph-image.ts` 用 `src/lib/ogPoster.ts`：抓開課封面（海報）→ 主題封面，用 sharp 轉 JPEG、放大模糊當底、海報完整置中（next/og 畫不出 WebP，所以不用 ImageResponse）；沒有圖時暖白底＋LOGO。Google Search Console（playcollegeee@gmail.com，網址前置字元）用 HTML 檔案驗證 `public/google6603571084087607.html`，**不可刪除**。結構化資料共用 `src/lib/jsonLd.ts`（2026-12-06，PR #61）：首頁機構＋網站名稱（WebSite），活動報名頁每個場次一筆 Event（只用報名頁已公開的工作坊費用；performer 用機構，不放老師個人）；sitemap 會列報名中的活動報名頁（營隊開課除外）。文案用「才藝／STEAM 教室」，立案核准前不用「補習班」字樣。工作坊、冬夏令營的搜尋標題與描述在 `src/lib/seo.ts`（2026-12-15，見 `docs/功能說明.md`「SEO 第二批」）：只用頁面上已公開的資訊，不自己編價格、日期或地點
- 核心設計：`attendance`（上課紀錄）是核心事件，觸發器自動發經驗值（讀該堂教案的 `lessons.xp`，沒有教案給 10）；0007 起不再每堂發裝備，裝備改成期末發放（角色養成系統處理，`lesson_rewards` 暫留未用）。學生上過哪些教案＝出席紀錄＋該堂 `sessions.lesson_id`；點數一律寫 `point_ledger` 流水帳
- 資料庫變更一律新增 `supabase/migrations/` 的 migration 檔，不要直接改線上資料表；哪些已在正式站執行，見 `docs/功能說明.md` 最後一段
- 新增或改動功能時，把細節寫進 `docs/功能說明.md` 對應段落，這份檔案只放全站通用的規則

## 開發注意事項

- 驗證方式（2026-11-04 起雲端環境可以 `npm install`，請先試；不行再用 esbuild 檢查語法）：
  1. `npm install && npx next build`（會跑 TypeScript 檢查）；不要把 package-lock.json 和 tsconfig 的自動修改提交
  2. 端對端測試：本機 Postgres＋PostgREST（GitHub releases 下載 static 版）＋一個模擬 Supabase Auth 的小 node 伺服器，`next start` 後用 Playwright 走流程、截圖（Chrome 在 `/usr/bin/google-chrome`；同一帳號登入超過 8 次會被次數限制擋，測試時清空 `rate_limits`；重新編譯後要先結束舊的 `next-server` 程序，否則新的伺服器起不來、測到的是舊版）
  3. 推到 GitHub 後用 `gh api repos/playcollegeee/website/commits/main/status` 確認 Vercel 編譯成功
  4. Postgres 16 可在本機啟動，用來測試 migration（需自建 `auth.users`、`auth.uid()` 替身）
- commit 作者用 `chisheng-edu <chishengca@gmail.com>`，程式註解用繁體中文
- 兒童個資：公開頁面只顯示角色暱稱；照片要家長同意才公開；所有資料表開 RLS
- 金鑰、密碼不可寫進程式或貼到網站欄位；需要時請使用者自己貼到 Vercel
- 刪除資料、刪除網站、改 DNS 等不可逆操作，執行前一定先問使用者
- 上線流程（2026-11-15 使用者指定；內建瀏覽器的 Supabase 或 GitHub 登出時，幫使用者打開登入頁、請他自己登入，沒有資料庫變更的部分可先上線）：做好後只問一次「要不要上線」，問的時候除了說明改了什麼，一定要附上預覽截圖（官網電腦版與手機版、後台畫面；2026-11-17 使用者要求，沒有預覽圖他無法確認）；使用者同意後一步到位：合併到 main、需要的 migration 由 Claude 用內建瀏覽器貼到 Supabase SQL Editor 並按 Run、確認 Vercel 部署成功與正式站正常，再回報結果。不要再請使用者自己按 Run

## 專案知識檔與待辦

最新進度、帳號、待辦、已決定方向在使用者電腦的 `D:\玩學院\專案文件\玩學院系統開發_現況總整理.md`（不放進公開的 GitHub）。有進度、決定或帳號變動時，要同步更新那份檔案。

// 活動與工作坊：型別與顯示文字（瀏覽器與伺服器都能用，不可引用 supabase）
export type ActivityKind = "workshop" | "camp" | "class" | "talk" | "event";
export type Audience = "kids" | "family" | "adult" | "all";
export type SignupMode = "contact" | "link" | "none";

// 一筆＝一個活動系列（0030 起；官網一個系列一張卡，對象 audience 只當小標籤）
export type Activity = {
  id: string;
  title: string;
  kind: ActivityKind;
  audience: Audience;
  audience_text: string | null;
  summary: string;
  tags: string[];
  schedule_text: string | null;
  price_text: string | null;
  signup: SignupMode;
  signup_url: string | null;
  image_url: string | null;
  storage_path: string | null;
  width: number;
  height: number;
  sort: number;
  published: boolean;
};

export const ACTIVITY_TAG = "activities";
export const ACTIVITY_FOLDER = "activities"; // 照片放在公開 bucket site-photos 的這個資料夾

export const KIND_LABEL: Record<ActivityKind, string> = {
  workshop: "工作坊",
  camp: "營隊",
  class: "常態課程",
  talk: "講座",
  event: "活動",
};

export const AUDIENCE_LABEL: Record<Audience, string> = {
  kids: "兒童",
  family: "親子",
  adult: "成人",
  all: "大人小孩都可以",
};


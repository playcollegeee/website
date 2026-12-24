import { cookies } from "next/headers";
import { isUuid, sbFetch, supabaseConfig } from "@/lib/supabase";
import { allow, clientIp } from "@/lib/rateLimit";
import { STAFF_COOKIE, verifyToken, type StaffToken } from "@/lib/session";
import { MISSING_LABEL, SIGNUP_STEPS, SOURCE_LABEL } from "@/lib/signupSteps";

// 報名表匿名步驟統計：只收步驟、漏填欄位代號、大致來源、手機或電腦；其他內容一律不收。
// 不論成功與否都回 204，前端不需要處理。
const done = () => new Response(null, { status: 204 });

export async function POST(req: Request) {
  // 預覽站和正式站共用資料庫，預覽站的瀏覽不列入
  if (!supabaseConfig() || process.env.VERCEL_ENV === "preview") return done();
  const text = await req.text().catch(() => "");
  if (!text || text.length > 1000) return done();
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return done();
  }
  const id = String(b?.id ?? "");
  const runId = String(b?.runId ?? "");
  const step = Number(b?.step);
  if (!isUuid(id) || !isUuid(runId) || !Number.isInteger(step) || step < 1 || step > SIGNUP_STEPS.length) return done();
  // 老師自己登入後台看報名頁，不列入統計
  if (await verifyToken<StaffToken>((await cookies()).get(STAFF_COOKIE)?.value)) return done();
  if (!(await allow("signupStep", clientIp(req.headers)))) return done();
  const missing = Array.isArray(b.missing) ? b.missing.filter((x): x is string => typeof x === "string" && Object.hasOwn(MISSING_LABEL, x)) : [];
  const source = Object.hasOwn(SOURCE_LABEL, String(b.source)) ? String(b.source) : "other";
  await sbFetch("rpc/log_signup_step", {
    method: "POST",
    body: JSON.stringify({ p_id: id, p_run: runId, p_step: step, p_missing: [...new Set(missing)], p_source: source, p_device: b.device === "mobile" ? "mobile" : "desktop" }),
  }).catch(() => undefined);
  return done();
}

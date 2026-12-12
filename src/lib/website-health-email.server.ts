import { supabaseAdmin } from "@/integrations/supabase/client.server";
type EmailAction = "signup" | "resend" | "verify" | "reset" | "missing" | "auth_email";
type EmailStatus = "pass" | "warning" | "fail" | "not_checked" | "accepted" | "rejected";

let lastCleanup = 0, windowMinute = 0, writes = 0;
/** Never store addresses, OTPs, credentials, message bodies or raw provider errors. */
export async function recordHealthEmailLog(source: "test" | "webhook", action: EmailAction, status: EmailStatus, detail: string) {
  const minute = Math.floor(Date.now() / 60000);
  if (minute !== windowMinute) { windowMinute = minute; writes = 0; }
  if (++writes > 100 && source === "webhook") return;
  try {
    if (Date.now() - lastCleanup > 3600000) {
      lastCleanup = Date.now();
      await supabaseAdmin.from("website_health_email_logs").delete().lt("created_at", new Date(Date.now() - 7*86400000).toISOString()).abortSignal(AbortSignal.timeout(1500));
    }
    await supabaseAdmin.from("website_health_email_logs").insert({ source, action, status, detail: detail.slice(0,500) }).abortSignal(AbortSignal.timeout(1500));
  } catch { /* health logging must not interrupt email sending */ }
}
export async function readHealthEmailLogs() {
  try {
    const { data, error } = await supabaseAdmin.from("website_health_email_logs").select("id,created_at,source,action,status,detail").gte("created_at", new Date(Date.now() - 7*86400000).toISOString()).order("created_at", { ascending: false }).limit(100).abortSignal(AbortSignal.timeout(4000));
    return { logs: data ?? [], available: !error };
  } catch { return { logs: [], available: false }; }
}

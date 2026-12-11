export const HEALTH_EVENTS = ["signup", "login", "verify", "resend", "reset", "server_error", "otp_delivery"] as const;
export type HealthEvent = typeof HEALTH_EVENTS[number];
export type HealthOutcome = "accepted" | "provider" | "captcha" | "rate_limit" | "credentials" | "verification" | "unknown";
export type HealthStatus = "pass" | "warning" | "fail" | "not_checked";
export type HealthCheck = { id: string; label: string; status: HealthStatus; detail: string; fix: string };

export function classifyAuthFailure(error: unknown): HealthOutcome {
  const e = error as { code?: string; status?: number; message?: string } | null;
  const text = (e?.code ?? "") + " " + (e?.message ?? "");
  if (e?.status === 429 || /rate.limit|too many|over_email_send/i.test(text)) return "rate_limit";
  if (/captcha|turnstile|human verification/i.test(text)) return "captcha";
  if (/otp|code is invalid|expired|email.not.confirmed/i.test(text)) return "verification";
  if (/invalid_credentials|invalid login|weak.password/i.test(text)) return "credentials";
  if ((e?.status ?? 0) >= 500 || /smtp|sending.*email|email.*send|network|fetch failed|failed to fetch/i.test(text)) return "provider";
  return "unknown";
}

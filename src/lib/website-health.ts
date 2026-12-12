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

export type ReviewedHealthCheck = HealthCheck & {
  description: string;
  solution: string;
  prompt: string;
  verification: string;
  aiReview: "supported" | "inconclusive" | "not_needed" | "unavailable";
};
export type EmailTestLog = {
  id: number;
  created_at: string;
  source: string;
  action: string;
  status: string;
  detail: string;
};
export function combineHealthChecks(first: HealthCheck[], second: HealthCheck[]): ReviewedHealthCheck[] {
  const previous = new Map(first.map(c => [c.id, c]));
  return second.map<ReviewedHealthCheck>(c => {
    const a = previous.get(c.id);
    const repeated = a?.status === c.status && a.detail === c.detail;
    const adverse = c.status === "fail" || c.status === "warning";
    const status = adverse && !repeated ? "warning" : c.status;
    return {
      ...c, status,
      description: c.detail,
      solution: c.fix || "No corrective action required.",
      prompt: adverse ? "Investigate " + c.label + ". Reproduce the check twice, compare timestamped evidence with provider logs, identify the root cause, propose the smallest safe fix, and verify the original failure is resolved. Do not expose secrets or make unapproved production changes. Observations: first scan: " + (a?.detail ?? "not observed") + "; second scan: " + c.detail : "",
      verification: repeated ? "Two scans agreed." : "Scans disagreed or evidence changed; this is not a confirmed outage.",
      aiReview: adverse ? "unavailable" : "not_needed",
    };
  });
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { classifyAuthFailure, HEALTH_EVENTS, type HealthCheck, type HealthEvent, type HealthOutcome, type HealthStatus } from "./website-health";

const env = (key: string) => process.env[key]?.trim();
const check = (id: string, label: string, status: HealthStatus, detail: string, fix = ""): HealthCheck => ({ id, label, status, detail, fix });
let minute = 0, writes = 0;
export async function recordHealthEvent(event: HealthEvent, outcome: HealthOutcome) {
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) { minute = now; writes = 0; }
  if (++writes > 300) return;
  try {
    await supabaseAdmin.rpc("record_website_health_event", { _event: event, _outcome: outcome }).abortSignal(AbortSignal.timeout(3000));
  } catch { /* telemetry must not block authentication */ }
}

function anonymousClient() {
  const url = env("SUPABASE_URL"), key = env("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !key) throw new Error("Authentication not configured");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === "Bearer " + key) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers, signal: init?.signal ?? AbortSignal.timeout(8000) });
    } },
  });
}

async function probe(id: string, label: string, fix: string, run: () => Promise<HealthCheck>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([run(), new Promise<HealthCheck>(resolve => {
      timer = setTimeout(() => resolve(check(id, label, "warning", "Check timed out.", fix)), 10000);
    })]);
  } catch { return check(id, label, "fail", "Service could not be reached or returned an error.", fix); }
  finally { if (timer) clearTimeout(timer); }
}

export async function websiteHealth(client: SupabaseClient<Database>) {
  const checks = await Promise.all([
    probe("db", "Database & migrations", "Check Supabase permissions and pending migrations.", async () => {
      const reads = await Promise.all([client.from("site_availability").select("id").limit(1), client.from("profiles").select("id", { head: true, count: "exact" }), client.from("subscription_plan_prices").select("plan_id").limit(1)]);
      return reads.some(r => r.error) ? check("db", "Database & migrations", "fail", "One or more core tables could not be read.", "Check database availability, RLS and migrations.") : check("db", "Database & migrations", "pass", "Core tables are readable.");
    }),
    probe("auth", "Authentication service", "Check Supabase Auth and email configuration.", async () => {
      const url = env("SUPABASE_URL"), key = env("SUPABASE_PUBLISHABLE_KEY");
      if (!url || !key) return check("auth", "Authentication service", "fail", "Authentication keys are missing.", "Configure Supabase Auth.");
      const response = await fetch(url.replace(/\/$/, "") + "/auth/v1/settings", { headers: { apikey: key }, redirect: "error", signal: AbortSignal.timeout(8000) });
      if (!response.ok) return check("auth", "Authentication service", "fail", "Auth returned HTTP " + response.status, "Check Auth keys and service availability.");
      const settings = await response.json() as { disable_signup?: boolean; mailer_autoconfirm?: boolean; external?: { email?: boolean } };
      if (settings.disable_signup || settings.external?.email === false || settings.mailer_autoconfirm === true) return check("auth", "Authentication service", "warning", "Signup is disabled or automatic confirmation is enabled.", "Review email signup and OTP requirements.");
      return check("auth", "Authentication service", "pass", "Provider is reachable. Email delivery is not confirmed by this check.");
    }),
    probe("rls", "Private data access", "Review RLS and anonymous permissions.", async () => {
      const anon = anonymousClient();
      const results = await Promise.all(["projects", "documents", "credit_balances", "user_roles"].map(async table => {
        const { count, error } = await anon.from(table as "projects" | "documents" | "credit_balances" | "user_roles").select("*", { head: true, count: "exact" });
        return { table, count, error };
      }));
      const leaks = results.filter(r => (r.count ?? 0) > 0);
      if (leaks.length) return check("rls", "Private data access", "fail", "Anonymous rows visible: " + leaks.map(r => r.table).join(", "), "Review access policies immediately.");
      if (results.some(r => r.error && r.error.code !== "42501")) return check("rls", "Private data access", "warning", "Some tables could not be verified.", "Review permissions and test cross-account isolation.");
      return check("rls", "Private data access", "pass", "No private rows visible in the sampled anonymous reads; not a complete security audit.");
    }),
    probe("ai", "OpenAI connectivity", "Check OpenAI credentials and provider status.", async () => {
      const key = env("OPENAI_API_KEY");
      if (!key) return check("ai", "OpenAI connectivity", "fail", "API key is missing.", "Configure OPENAI_API_KEY.");
      const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer " + key }, redirect: "error", signal: AbortSignal.timeout(8000) });
      await r.body?.cancel().catch(() => {});
      return check("ai", "OpenAI connectivity", r.ok ? "pass" : "fail", r.ok ? "Model catalog reachable; generation and billing are not tested." : "Provider returned HTTP " + r.status, "Check API credentials and provider status.");
    }),
    probe("payments", "Razorpay connectivity", "Check the Razorpay connection and gateway permissions.", async () => {
      const { configuredRazorpayEnvironment, razorpay } = await import("./razorpay.server");
      const mode = configuredRazorpayEnvironment();
      if (!mode) return check("payments", "Razorpay connectivity", "not_checked", "Payment connection is not configured.", "Configure the active Razorpay connection.");
      await razorpay("orders?count=1");
      return check("payments", "Razorpay connectivity", "pass", "Read-only " + mode + " connection succeeded. No payment was created.");
    }),
    probe("headers", "Website routes & security headers", "Review deployment, CDN and security headers.", async () => {
      const base = new URL(env("WEBSITE_HEALTH_ORIGIN") || "https://getprojecthelper.com");
      if (base.protocol !== "https:" || base.username || base.password || base.pathname !== "/" || base.search || base.hash) return check("headers", "Website routes & security headers", "warning", "Invalid HTTPS origin.", "Set WEBSITE_HEALTH_ORIGIN to a trusted HTTPS origin.");
      const pages = await Promise.all(["/", "/auth", "/pricing", "/reset-password"].map(async path => {
        const r = await fetch(new URL(path, base), { redirect: "manual", signal: AbortSignal.timeout(8000) });
        const missing = ["x-content-type-options","referrer-policy","strict-transport-security"].filter(h => !r.headers.has(h));
        await r.body?.cancel().catch(() => {});
        return { path, status: r.status, missing };
      }));
      const failed = pages.filter(p => p.status >= 400 || p.status < 200);
      if (failed.length) return check("headers", "Website routes & security headers", "fail", failed.map(p => p.path + ": HTTP " + p.status).join("; "), "Review deployment and route availability.");
      const missing = [...new Set(pages.flatMap(p => p.missing))];
      return check("headers", "Website routes & security headers", missing.length || pages.some(p => p.status >= 300) ? "warning" : "pass", missing.length ? "Missing headers: " + missing.join(", ") : pages.some(p => p.status >= 300) ? "Some routes redirect; final destinations not checked." : "Public routes responded with sampled security headers.", "Review CDN and security headers; browser rendering is not tested.");
    }),
  ]);
  checks.push(check("captcha", "Cloudflare Turnstile configuration", env("TURNSTILE_SITE_KEY") && env("TURNSTILE_SECRET_KEY") ? "pass" : "fail", env("TURNSTILE_SITE_KEY") && env("TURNSTILE_SECRET_KEY") ? "Both keys are configured. A real challenge still needs testing." : "One or both Turnstile keys are missing.", "Check the site key, secret and allowed hosts."));
  checks.push(check("email", "Authentication email configuration", env("LOVABLE_API_KEY") ? "warning" : "fail", env("LOVABLE_API_KEY") ? "Email API credential is configured; it does not prove delivery." : "Lovable email credential is missing.", "Test the dedicated inbox and inspect the provider's sender verification and delivery logs."));
  checks.push(await probe("telemetry", "Authentication & server signals", "Apply the health migration and check service-role access.", async () => {
    const since = new Date(Date.now() - 24 * 3600000).toISOString();
    const query = (start: number) => supabaseAdmin.from("website_health_events").select("event,outcome,count").gte("hour", since).order("hour").order("event").order("outcome").range(start, start + 499);
    const first = await query(0);
    const rest = first.data?.length === 500 ? await Promise.all([query(500), query(1000)]) : [];
    const pages = [first, ...rest];
    if (pages.some(p => p.error)) return check("telemetry", "Authentication & server signals", "warning", "Health counters are unavailable.", "Apply the website health migration.");
    const rows = pages.flatMap(p => p.data ?? []);
    for (const event of HEALTH_EVENTS) {
      const related = rows.filter(r => r.event === event);
      const sum = (outcome: string) => related.filter(r => r.outcome === outcome).reduce((a, r) => a + r.count, 0);
      const received = sum("accepted"), provider = sum("provider"), captcha = sum("captcha"), limit = sum("rate_limit"), verification = sum("verification"), credentials = sum("credentials"), unknown = sum("unknown");
      const warn = provider + captcha + limit + unknown + (event === "verify" ? verification : 0) > 0 || (event === "resend" && received > 0);
      checks.push(check("signal-" + event, event === "otp_delivery" ? "Test OTP inbox delivery" : event.replaceAll("_", " "), warn ? "warning" : received ? "pass" : "not_checked", related.length ? [received + " accepted", provider + " provider/server failures", captcha + " CAPTCHA", limit + " rate limited", verification + " verification", credentials + " credentials", unknown + " other"].join(" · ") : "No recorded events in the last 24 hours.", event === "otp_delivery" || event === "resend" || event === "signup" ? "Inspect email delivery logs, sender identity, quotas and inbox test." : "Review service logs and reproduce the affected flow."));
    }
    return check("telemetry", "Authentication & server signals", "pass", "Aggregate health counters are readable; no personal data is stored.");
  }));
  return { checks, checkedAt: new Date().toISOString(), testConfigured: Boolean(env("WEBSITE_HEALTH_TEST_EMAIL") && env("WEBSITE_HEALTH_TEST_PASSWORD")) };
}

export type TestAction = "signup" | "login" | "resend" | "verify" | "reset" | "missing";
const lastTest = new Map<string, number>();
export async function testAuth(data: { action: TestAction; token?: string | undefined; otp?: string | undefined }, request: { origin: string; hostname: string; ip: string | null }): Promise<HealthCheck> {
  const done = (status: HealthStatus, detail: string, fix = "") => check("test-" + data.action, "Test " + data.action, status, detail, fix);
  const email = env("WEBSITE_HEALTH_TEST_EMAIL"), password = env("WEBSITE_HEALTH_TEST_PASSWORD");
  if (!email || !password) return done("not_checked", "Dedicated test account is not configured.", "Configure the two test account secrets.");
  if (Date.now() - (lastTest.get(data.action) ?? 0) < 30000) return done("warning", "Wait 30 seconds before repeating this test.");
  lastTest.set(data.action, Date.now());
  if (data.action === "missing") { await recordHealthEvent("otp_delivery", "provider"); return done("warning", "Test inbox did not receive the code.", "Inspect sender verification, provider logs, DNS, spam and quotas."); }
  if (!data.token) return done("not_checked", "Complete the real CAPTCHA first.");
  if (data.action === "verify" && !data.otp) return done("not_checked", "Enter the code from the dedicated test inbox.");
  try {
    const { verifyTurnstileToken } = await import("./turnstile.server");
    await verifyTurnstileToken(data.token, { secret: env("TURNSTILE_SECRET_KEY"), hostname: request.hostname, ip: request.ip, action: data.action === "reset" ? "login" : data.action === "resend" ? "verify" : data.action });
    const client = anonymousClient();
    if (data.action === "signup") {
      const r = await client.auth.signUp({ email, password, options: { emailRedirectTo: request.origin, data: { full_name: "Website health test" } } });
      if (r.error) throw r.error;
      if (r.data.session) { await client.auth.signOut({ scope: "local" }); return done("fail", "Signup created a session without OTP confirmation.", "Require email confirmation."); }
      if (!r.data.user?.identities?.length) return done("warning", "Signup response inconclusive; this address may already exist.", "Use a fresh dedicated test address.");
      return done("warning", "Signup accepted; verify the code received in the dedicated inbox.", "No delivery guarantee until the code is verified.");
    }
    if (data.action === "resend") {
      const r = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: request.origin } });
      if (r.error) throw r.error;
      return done("warning", "Resend accepted; verify the newest code.");
    }
    if (data.action === "reset") {
      const r = await client.auth.resetPasswordForEmail(email, { redirectTo: request.origin + "/reset-password" });
      if (r.error) throw r.error;
      return done("warning", "Recovery email requested; inspect the inbox. No password was changed.");
    }
    const r = data.action === "verify" ? await client.auth.verifyOtp({ type: "signup", email, token: data.otp! }) : await client.auth.signInWithPassword({ email, password });
    if (r.error) throw r.error;
    try {
      if (!r.data.session || !r.data.user) return done("fail", "No authenticated session returned.", "Check Auth settings and test account.");
      const role = await client.rpc("has_role", { _user_id: r.data.user.id, _role: "admin" });
      if (role.error || role.data !== false) return done("warning", "Non-admin test-account role could not be confirmed.", "Use a dedicated non-admin account.");
      if (data.action === "verify") await recordHealthEvent("otp_delivery", "accepted");
      return done("pass", data.action === "verify" ? "OTP verified and test account authenticated." : "Dedicated non-admin login succeeded.");
    } finally { if (r.data.session) await client.auth.signOut({ scope: "local" }); }
  } catch (error) {
    const category = classifyAuthFailure(error);
    return done("fail", "Test returned a " + category + " error.", category === "captcha" ? "Check Turnstile configuration." : category === "rate_limit" ? "Check provider quotas and cooldowns." : "Inspect Auth and email provider logs; verify test account credentials.");
  }
}

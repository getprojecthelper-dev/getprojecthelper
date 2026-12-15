import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { classifyAuthFailure, type HealthOutcome } from "./website-health";

// The site key is public; it's served from the server so it lives with the secret.
export const getTurnstileSiteKey = createServerFn({ method: "GET" }).handler(async () => {
  const { isLocalTurnstileTestHost, LOCAL_TURNSTILE_TEST_SITE_KEY } = await import("./turnstile.server");
  const hostname = getRequestUrl().hostname;
  return {
    siteKey: isLocalTurnstileTestHost(hostname)
      ? LOCAL_TURNSTILE_TEST_SITE_KEY
      : (process.env["TURNSTILE_SITE_KEY"] ?? ""),
  };
});

export const submitVerifiedAuth = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        token: z.string().min(1).max(2048),
        kind: z.enum(["login", "signup", "reset", "verify", "resend"]),
        email: z.string().trim().email().max(255),
        password: z.string().min(8).max(72).optional(),
        fullName: z.string().trim().min(2).max(120).optional(),
        termsAccepted: z.boolean().optional(),
        otp: z
          .string()
          .trim()
          .regex(/^\d{6,8}$/, "Enter the 6-digit code from your email.")
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    let outcome: HealthOutcome = "accepted";
    try {
    const {
      isLocalTurnstileTestHost,
      LOCAL_TURNSTILE_TEST_SECRET_KEY,
      verifyTurnstileToken,
      turnstileHostname,
    } = await import("./turnstile.server");
    const requestUrl = getRequestUrl();
    const hostname = turnstileHostname(requestUrl.href);
    const localTestMode = isLocalTurnstileTestHost(hostname);
    if ((data.kind === "login" || data.kind === "signup") && !data.password) {
      throw new Error("Enter your password.");
    }
    if (data.kind === "signup" && (!data.fullName || data.termsAccepted !== true)) {
      throw new Error("Enter your name and accept the Terms and Conditions.");
    }
    if (data.kind === "verify" && !data.otp) throw new Error("Enter the code from your email.");
    await verifyTurnstileToken(data.token, {
      secret: localTestMode
        ? LOCAL_TURNSTILE_TEST_SECRET_KEY
        : process.env["TURNSTILE_SECRET_KEY"],
      action:
        data.kind === "reset"
          ? "login"
          : data.kind === "verify" || data.kind === "resend"
            ? "verify"
            : data.kind,
      hostname,
      ip: getRequestHeader("cf-connecting-ip") ?? null,
      allowLocalTestResponse: localTestMode,
    });
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Authentication is not configured.");
    const authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
            headers.delete("Authorization");
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    if (data.kind === "reset") {
      const { error } = await authClient.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${requestUrl.origin}/reset-password`,
      });
      if (error) throw new Error(error.message);
      return { session: null };
    }
    if (data.kind === "resend") {
      const { error } = await authClient.auth.resend({
        type: "signup",
        email: data.email,
        options: { emailRedirectTo: requestUrl.origin },
      });
      if (error) throw new Error(error.message);
      return { session: null };
    }
    if (data.kind === "verify") {
      const { data: verified, error } = await authClient.auth.verifyOtp({
        type: "signup",
        email: data.email,
        token: data.otp!,
      });
      if (error)
        throw new Error("That code is invalid or has expired. Request a new code and try again.");
      const session = verified.session;
      if (!session) throw new Error("Your email is verified. Please log in to continue.");
      return {
        session: { access_token: session.access_token, refresh_token: session.refresh_token },
      };
    }
    const password = data.password;
    if (!password) throw new Error("Enter your password.");
    const result =
      data.kind === "signup"
        ? await authClient.auth.signUp({
            email: data.email,
            password,
            options: {
              emailRedirectTo: requestUrl.origin,
              data: { full_name: data.fullName },
            },
          })
        : await authClient.auth.signInWithPassword({ email: data.email, password });
    const authError = result.error;
    if (
      data.kind === "signup" &&
      (authError?.code === "user_already_exists" ||
        authError?.code === "email_exists" ||
        /^user already registered\.?$/i.test(authError?.message ?? "") ||
        (!authError && result.data.user?.identities?.length === 0))
    ) {
      throw new Error("An account already exists for this email. Please log in.");
    }
    if (authError) throw new Error(authError.message);
    // Signup never authenticates here, even if account settings are changed later.
    const session = data.kind === "login" ? result.data.session : null;
    return {
      session: session
        ? { access_token: session.access_token, refresh_token: session.refresh_token }
        : null,
    };
    } catch (error) {
      outcome = classifyAuthFailure(error);
      throw error;
    } finally {
      // Record only bounded aggregate outcomes, never addresses, credentials or codes.
      void import("./website-health.server").then(({ recordHealthEvent }) => recordHealthEvent(data.kind, outcome)).catch(() => {});
    }
  });

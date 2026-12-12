import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/admin-codes";

export const getWebsiteHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { reviewedWebsiteHealth } = await import("./website-health-review.server");
    return reviewedWebsiteHealth(context.supabase);
  });

export const runWebsiteHealthTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    action: z.enum(["signup", "login", "resend", "verify", "reset", "missing"]),
    token: z.string().min(1).max(2048).optional(),
    otp: z.string().regex(/^\d{6,8}$/).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { testAuth } = await import("./website-health.server");
    const { turnstileHostname } = await import("./turnstile.server");
    const url = getRequestUrl();
    const result = await testAuth(data, { origin: url.origin, hostname: turnstileHostname(url.href), ip: getRequestHeader("cf-connecting-ip") ?? null });
    if (data.action !== "login") {
      const { recordHealthEmailLog } = await import("./website-health-email.server");
      await recordHealthEmailLog("test", data.action, result.status, result.detail);
    }
    return result;
  });

export const getWebsiteHealthEmailLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { readHealthEmailLogs } = await import("./website-health-email.server");
    return readHealthEmailLogs();
  });

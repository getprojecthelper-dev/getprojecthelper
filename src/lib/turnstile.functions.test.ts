import { beforeEach, describe, expect, it, vi } from "vitest";

const { verify, createClient, signIn, signUp, reset, verifyOtp, resend } = vi.hoisted(() => ({
  verify: vi.fn(),
  createClient: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  reset: vi.fn(),
  verifyOtp: vi.fn(),
  resend: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    handler: (handler: unknown) => handler,
    inputValidator: () => ({ handler: (handler: unknown) => handler }),
  }),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeader: () => undefined,
  getRequestUrl: () => new URL("https://www.getprojecthelper.com/auth"),
}));
vi.mock("./turnstile.server", () => ({
  verifyTurnstileToken: verify,
  turnstileHostname: () => "www.getprojecthelper.com",
  isLocalTurnstileTestHost: () => false,
  LOCAL_TURNSTILE_TEST_SECRET_KEY: "test-secret",
  LOCAL_TURNSTILE_TEST_SITE_KEY: "test-site-key",
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
import { submitVerifiedAuth } from "./turnstile.functions";

type AuthInput = {
  kind: "login" | "signup" | "reset" | "verify" | "resend";
  token: string;
  email: string;
  password?: string;
  fullName?: string;
  termsAccepted?: boolean;
  otp?: string;
};
const submit = submitVerifiedAuth as unknown as (input: { data: AuthInput }) => Promise<unknown>;
const input = {
  kind: "login" as const,
  token: "test-token",
  email: "student@example.invalid",
  password: "test-password",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-public-key");
  createClient.mockReturnValue({
    auth: {
      signInWithPassword: signIn,
      signUp,
      resetPasswordForEmail: reset,
      verifyOtp,
      resend,
    },
  });
});

describe("verified account handlers", () => {
  for (const kind of ["login", "signup", "reset", "verify", "resend"] as const) {
    it(`does not perform ${kind} when human verification fails`, async () => {
      verify.mockRejectedValue(new Error("Human verification failed"));
      await expect(
        submit({
          data: {
            ...input,
            kind,
            fullName: "Test Student",
            termsAccepted: true,
            otp: "123456",
          },
        }),
      ).rejects.toThrow("Human verification failed");
      expect(createClient).not.toHaveBeenCalled();
      expect(signIn).not.toHaveBeenCalled();
      expect(signUp).not.toHaveBeenCalled();
      expect(reset).not.toHaveBeenCalled();
      expect(verifyOtp).not.toHaveBeenCalled();
      expect(resend).not.toHaveBeenCalled();
    });
  }

  it("redeems once before logging in and returns only session credentials", async () => {
    verify.mockResolvedValue(undefined);
    signIn.mockResolvedValue({
      data: {
        session: {
          access_token: "test-access",
          refresh_token: "test-refresh",
          extra: "not-returned",
        },
      },
      error: null,
    });
    await expect(submit({ data: input })).resolves.toEqual({
      session: { access_token: "test-access", refresh_token: "test-refresh" },
    });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledWith(
      "test-token",
      expect.objectContaining({ action: "login", hostname: "www.getprojecthelper.com" }),
    );
    expect(signIn).toHaveBeenCalledWith({ email: input.email, password: input.password });
  });

  it("keeps the reset redirect on the request's own origin", async () => {
    verify.mockResolvedValue(undefined);
    reset.mockResolvedValue({ error: null });
    await submit({ data: { kind: "reset", token: "test-token", email: input.email } });
    expect(reset).toHaveBeenCalledWith(input.email, {
      redirectTo: "https://www.getprojecthelper.com/reset-password",
    });
  });

  it("requires accepted terms for signup before redeeming the token", async () => {
    await expect(
      submit({
        data: { ...input, kind: "signup", fullName: "Test Student", termsAccepted: false },
      }),
    ).rejects.toThrow("Terms and Conditions");
    expect(verify).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("does not authenticate a new signup before OTP verification", async () => {
    verify.mockResolvedValue(undefined);
    signUp.mockResolvedValue({
      data: {
        session: { access_token: "must-not-be-returned", refresh_token: "must-not-be-returned" },
      },
      error: null,
    });
    await expect(
      submit({
        data: {
          ...input,
          kind: "signup",
          fullName: "Test Student",
          termsAccepted: true,
        },
      }),
    ).resolves.toEqual({ session: null });
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("tells an existing account to log in instead of waiting for a code", async () => {
    verify.mockResolvedValue(undefined);
    signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    await expect(
      submit({ data: { ...input, kind: "signup", fullName: "Test Student", termsAccepted: true } }),
    ).rejects.toThrow("already exists");
  });

  it("authenticates only after the signup OTP is accepted", async () => {
    verify.mockResolvedValue(undefined);
    verifyOtp.mockResolvedValue({
      data: {
        session: {
          access_token: "verified-access",
          refresh_token: "verified-refresh",
          extra: "not-returned",
        },
      },
      error: null,
    });
    await expect(
      submit({
        data: {
          kind: "verify",
          token: "test-token",
          email: input.email,
          otp: "123456",
        },
      }),
    ).resolves.toEqual({
      session: { access_token: "verified-access", refresh_token: "verified-refresh" },
    });
    expect(verify).toHaveBeenCalledWith(
      "test-token",
      expect.objectContaining({ action: "verify" }),
    );
    expect(verifyOtp).toHaveBeenCalledWith({ type: "signup", email: input.email, token: "123456" });
  });

  it("rejects an invalid or expired OTP without a session", async () => {
    verify.mockResolvedValue(undefined);
    verifyOtp.mockResolvedValue({
      data: { session: null },
      error: { message: "Token has expired or is invalid" },
    });
    await expect(
      submit({
        data: {
          kind: "verify",
          token: "test-token",
          email: input.email,
          otp: "000000",
        },
      }),
    ).rejects.toThrow("invalid or has expired");
  });

  it("requires an OTP before redeeming human verification", async () => {
    await expect(
      submit({
        data: {
          kind: "verify",
          token: "test-token",
          email: input.email,
        },
      }),
    ).rejects.toThrow("Enter the code");
    expect(verify).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("resends a signup OTP without creating a session", async () => {
    verify.mockResolvedValue(undefined);
    resend.mockResolvedValue({ error: null });
    await expect(
      submit({
        data: {
          kind: "resend",
          token: "test-token",
          email: input.email,
        },
      }),
    ).resolves.toEqual({ session: null });
    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: input.email,
      options: { emailRedirectTo: "https://www.getprojecthelper.com" },
    });
  });
});

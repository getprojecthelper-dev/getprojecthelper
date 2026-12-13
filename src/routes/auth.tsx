import brandMark from "@/assets/mentor-mark.png";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MaterialIcon } from "@/components/material-icon";
import { useAuth } from "@/hooks/use-auth";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { submitVerifiedAuth } from "@/lib/turnstile.functions";

const searchSchema = z.object({
  mode: z.enum(["login", "signup"]).default("login").catch("login"),
});

const existingAccountNotice = "An account already exists for this email. Please log in.";

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in — Get Project Helper" },
      { name: "description", content: "Log in or create your Get Project Helper account." },
      { property: "og:title", content: "Sign in — Get Project Helper" },
      { property: "og:description", content: "Log in or create your Get Project Helper account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthPage,
});

const credentials = z.object({
  email: z.string().trim().email("Enter a valid email address").max(255),
  password: z.string().min(8, "Use at least 8 characters").max(72),
});

function getPasswordFeedback(password: string) {
  if (!password) return null;
  if (password.length < 8) {
    return { score: 0, label: "Use at least 8 characters", tone: "short" };
  }

  const score =
    1 +
    Number(password.length >= 12) +
    Number(/[a-z]/i.test(password) && /\d|[^a-z\d]/i.test(password)) +
    Number(/[a-z]/.test(password) && /[A-Z]/.test(password));

  return {
    score,
    label:
      score >= 4 ? "Strong password" : score >= 2 ? "Good password" : "Password meets the minimum",
    tone: score >= 4 ? "strong" : score >= 2 ? "good" : "minimum",
  };
}

function AuthPage() {
  const { mode } = Route.useSearch();
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [otp, setOtp] = useState("");
  const passwordFeedback =
    mode === "signup" && !pendingVerification ? getPasswordFeedback(password) : null;
  const isLocalPreview =
    typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);

  useEffect(() => {
    if (!loading && session) void navigate({ to: "/welcome", replace: true });
  }, [loading, session, navigate]);

  useEffect(() => {
    setPendingVerification(false);
    setOtp("");
    setNotice(null);
    if (mode === "signup") setTermsAccepted(false);
  }, [mode]);

  // Count the sign-up cooldown down once per second so the button re-enables itself.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const submit = async (kind: "login" | "signup") => {
    if (kind === "signup" && cooldown > 0) return;
    if (kind === "signup" && !termsAccepted) {
      toast.error("Please accept the Terms and Conditions to create an account.");
      return;
    }
    const parsed = credentials.safeParse({ email, password });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check your details");
      return;
    }
    if (!captchaToken) {
      toast.error("Please complete the human verification.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await submitVerifiedAuth({
        data: {
          kind,
          token: captchaToken,
          ...parsed.data,
          ...(kind === "signup" ? { fullName: fullName.trim(), termsAccepted } : {}),
        },
      });
      if (result.session && kind === "login") {
        const { error } = await supabase.auth.setSession(result.session);
        if (error) throw error;
      } else if (kind === "signup") {
        setPassword("");
        setOtp("");
        setPendingVerification(true);
        setCooldown(60);
        setNotice(
          `We sent a verification code to ${parsed.data.email}. Check your inbox and spam folder, then enter it below to open your workspace.`,
        );
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message : "Authentication failed";
      const status = (error as { status?: number } | null)?.status;
      const seconds = Number(/after (\d+) seconds/.exec(raw)?.[1] ?? 0);

      if (kind === "signup" && raw === existingAccountNotice) {
        setNotice(existingAccountNotice);
      } else if (
        kind === "signup" &&
        (status === 429 || /only request this after|rate limit/i.test(raw))
      ) {
        // The confirmation email was already sent moments ago; stop the retry loop.
        setCooldown(seconds > 0 ? seconds : 60);
        setNotice(
          "We already sent your verification code — please check your inbox (and spam folder). You can try again in a moment if it doesn't arrive.",
        );
      } else if (kind === "login" && /email not confirmed/i.test(raw)) {
        setPendingVerification(true);
        setOtp("");
        setNotice(
          "Your email is not verified yet. Check your inbox and spam folder, or resend a code below.",
        );
      } else if (/weak|pwned|known to be/i.test(raw)) {
        setNotice(
          "That password is too easy to guess. Use at least 8 characters and mix in numbers or symbols — avoid common words.",
        );
      } else {
        toast.error(raw);
      }
    } finally {
      setBusy(false);
      setCaptchaToken(null);
      setCaptchaReset((k) => k + 1);
    }
  };

  const verifyEmail = async () => {
    const code = otp.trim();
    if (!/^\d{6,8}$/.test(code)) {
      toast.error("Enter the 6-digit code from your email.");
      return;
    }
    if (!captchaToken) {
      toast.error("Please complete the human verification.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await submitVerifiedAuth({
        data: {
          kind: "verify",
          token: captchaToken,
          email: email.trim(),
          otp: code,
        },
      });
      if (!result.session) throw new Error("Your email is verified. Please log in to continue.");
      const { error } = await supabase.auth.setSession(result.session);
      if (error) throw error;
      // AuthProvider receives the verified session and opens the workspace.
    } catch (error) {
      const message = error instanceof Error ? error.message : "We couldn't verify that code.";
      setNotice(message);
      toast.error(message);
    } finally {
      setBusy(false);
      setCaptchaToken(null);
      setCaptchaReset((key) => key + 1);
    }
  };

  const resendCode = async () => {
    if (busy || cooldown > 0) return;
    if (!captchaToken) {
      toast.error("Please complete the human verification.");
      return;
    }
    setBusy(true);
    try {
      await submitVerifiedAuth({
        data: {
          kind: "resend",
          token: captchaToken,
          email: email.trim(),
        },
      });
      setOtp("");
      setCooldown(60);
      setNotice(`We sent a new verification code to ${email.trim()}. Check your inbox and spam folder.`);
    } catch (error) {
      const raw = error instanceof Error ? error.message : "We couldn't resend the code.";
      const seconds = Number(/after (\d+) seconds/.exec(raw)?.[1] ?? 0);
      if (seconds > 0) setCooldown(seconds);
      setNotice(raw);
      toast.error(raw);
    } finally {
      setBusy(false);
      setCaptchaToken(null);
      setCaptchaReset((key) => key + 1);
    }
  };

  const forgotPassword = async () => {
    if (busy) return;
    const parsed = z.string().trim().email().safeParse(email);
    if (!parsed.success) {
      toast.error("Enter your email address first, then choose Forgot password.");
      return;
    }
    if (!captchaToken) {
      toast.error("Please complete the human verification.");
      return;
    }
    setBusy(true);
    try {
      await submitVerifiedAuth({
        data: { kind: "reset", token: captchaToken, email: parsed.data },
      });
      setNotice("If that address has an account, a reset link is on its way.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn't send the reset link.");
    } finally {
      setBusy(false);
      setCaptchaToken(null);
      setCaptchaReset((k) => k + 1);
    }
  };

  const google = async () => {
    if (busy) return;
    // Lovable Cloud provides this OAuth broker only on a published Lovable URL.
    // Sending a local Vite preview to /~oauth/initiate results in a 404.
    if (isLocalPreview) {
      toast.info(
        "Google sign-in is available on the published site. Use email and password while previewing locally.",
      );
      return;
    }
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin,
        extraParams: { prompt: "select_account" },
      });
      if (result.error) throw result.error;
      if (result.redirected) return;

      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!data.session) throw new Error("Google did not return a valid session.");
      // AuthProvider receives the confirmed session and moves the user to the dashboard.
    } catch (error) {
      setBusy(false);
      toast.error(
        error instanceof Error ? error.message : "Google sign-in didn't work. Try again.",
      );
    }
  };

  return (
    <main
      className={`auth-stage relative isolate grid min-h-dvh w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] overflow-x-clip font-sans lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] ${mode === "login" ? "auth-login-compact" : "auth-signup-compact"}`}
    >
      <section
        className="auth-promise relative hidden min-w-0 overflow-hidden px-10 py-10 text-auth-pine lg:flex lg:flex-col xl:px-[clamp(3rem,8vw,9rem)]"
        aria-label="Get Project Helper overview"
      >
        <div className="auth-promise-art" aria-hidden="true">
          <svg viewBox="0 0 1000 800" preserveAspectRatio="none">
            <path
              className="auth-promise-route auth-promise-route--blue"
              d="M-80 560 C155 470 280 650 500 505 S790 300 1080 365"
            />
            <path
              className="auth-promise-route auth-promise-route--red"
              d="M-80 300 C190 380 310 120 555 225 S820 390 1080 150"
            />
            <path
              className="auth-promise-route auth-promise-route--green"
              d="M-80 625 C190 680 330 360 570 415 S835 590 1080 245"
            />
            <path
              className="auth-promise-route auth-promise-route--yellow"
              d="M180 850 C320 650 390 350 635 190 S900 185 1080 60"
            />
            <circle className="auth-promise-node auth-promise-node--blue" cx="500" cy="505" r="5" />
            <circle className="auth-promise-node auth-promise-node--red" cx="555" cy="225" r="5" />
            <circle
              className="auth-promise-node auth-promise-node--green"
              cx="570"
              cy="415"
              r="5"
            />
            <circle
              className="auth-promise-node auth-promise-node--yellow"
              cx="635"
              cy="190"
              r="5"
            />
          </svg>
        </div>
        <header className="auth-promise-header relative z-10 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 font-display text-lg font-semibold tracking-[-.04em] text-auth-pine">
            <img
              src={brandMark}
              alt=""
              width={512}
              height={512}
              className="size-8 rounded-xl object-cover"
            />
            <span>GetProjectHelper</span>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-auth-mist transition-colors hover:text-auth-pine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-auth-coral"
          >
            <MaterialIcon name="arrow_back" className="text-base" /> Back to home
          </Link>
        </header>
        <div className="auth-promise-copy relative z-10 my-auto max-w-2xl py-12">
          <p className="auth-promise-eyebrow mb-5 text-xs font-semibold uppercase tracking-[0.16em] text-auth-coral">
            <span className="auth-google-dots" aria-hidden="true">
              <i /> <i /> <i /> <i />
            </span>
            YOUR NEXT PROJECT STARTS HERE
          </p>
          <h1 className="max-w-[13ch] font-display text-[clamp(2.75rem,4.2vw,4.75rem)] font-semibold leading-[0.99] tracking-[-.07em] text-auth-pine">
            From a first brief to a finished project.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-auth-mist sm:text-lg sm:leading-8">
            Start with a job description, a college brief, or a professional goal. Get a clear plan
            and step-by-step support to build an end-to-end project.
          </p>
        </div>
      </section>

      <section className="relative flex min-h-0 min-w-0 items-center justify-center px-4 py-2 sm:px-6 sm:py-3 lg:px-6 xl:px-10 2xl:px-16">
        <div
          className="auth-mobile-glow pointer-events-none absolute inset-0 lg:hidden"
          aria-hidden="true"
        />
        <div className="auth-motion-art" aria-hidden="true">
          <span className="auth-motion-orbit auth-motion-orbit--blue" />
          <span className="auth-motion-orbit auth-motion-orbit--green" />
          <span className="auth-motion-orbit auth-motion-orbit--orange" />
          <span className="auth-motion-orbit auth-motion-orbit--yellow" />
        </div>
        <div className="relative z-10 w-full min-w-0 max-w-[400px] py-0 auth-entrance">
          <Link
            to="/"
            className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-auth-mist transition-colors hover:text-auth-pine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-auth-coral lg:hidden"
          >
            <MaterialIcon name="arrow_back" className="text-base" /> Back to home
          </Link>

          <section
            className="auth-sheet rounded-[20px] border border-auth-line bg-auth-light text-auth-pine shadow-auth-sheet"
            aria-labelledby="auth-heading"
          >
            <div className="px-5 py-5 sm:px-7 sm:py-6">
              <div className="auth-card-brand flex items-center gap-3">
                <img
                  src={brandMark}
                  alt=""
                  width={512}
                  height={512}
                  className="auth-brand-mark size-8 rounded-xl object-cover"
                />
                <span className="font-display text-base font-semibold tracking-[-.03em] text-auth-pine">
                  GetProjectHelper
                </span>
              </div>
              <div className={`text-left ${mode === "login" ? "mb-5 mt-7" : "mb-4 mt-6"}`}>
                <h2
                  id="auth-heading"
                  className="font-display text-[26px] font-semibold tracking-[-0.045em] text-auth-pine sm:text-[28px]"
                >
                  {pendingVerification
                    ? "Verify your email"
                    : mode === "signup"
                      ? "Create your workspace"
                      : "Welcome back"}
                </h2>
                <p className="mt-2 text-sm leading-6 text-auth-sage">
                  {pendingVerification
                    ? "Enter the code we emailed you. Your workspace stays locked until it is verified."
                    : mode === "signup"
                      ? "Start building a project you’ll be proud to share."
                      : "Sign in to continue where you left off."}
                </p>
              </div>

              {!pendingVerification && (
                <div
                  className={`auth-mode-tabs relative grid grid-cols-2 border-b border-auth-line ${mode === "login" ? "mb-3" : "mb-2"}`}
                  aria-label="Account mode"
                >
                  <span
                    className={`auth-mode-indicator ${mode === "signup" ? "is-signup" : ""}`}
                    aria-hidden="true"
                  />
                  {(["login", "signup"] as const).map((option) => (
                    <Button
                      key={option}
                      type="button"
                      variant="ghost"
                      aria-current={mode === option ? "page" : undefined}
                      onClick={() => {
                        setNotice(null);
                        void navigate({ to: "/auth", search: { mode: option } });
                      }}
                      className={`relative z-10 h-10 rounded-none bg-transparent font-semibold shadow-none transition-colors hover:bg-auth-pine/5 ${mode === option ? "text-auth-pine" : "text-auth-sage"}`}
                    >
                      {option === "login" ? "Log in" : "Sign up"}
                    </Button>
                  ))}
                </div>
              )}

              {pendingVerification ? (
                <form
                  className="auth-form space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void verifyEmail();
                  }}
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-3 rounded-xl border border-auth-line bg-auth-pine/[0.04] p-4">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-auth-pine/10 text-auth-pine">
                        <MailCheck aria-hidden="true" className="size-5" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-semibold text-auth-pine">
                          Check your email
                        </h2>
                        <p className="mt-1 break-all text-sm text-auth-sage">{email}</p>
                        <p className="mt-2 text-xs leading-5 text-auth-sage">
                          Your code expires 10 minutes after it was sent.
                        </p>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="signup-otp" className="text-sm font-medium text-auth-pine">
                        Verification code
                      </Label>
                      <Input
                        id="signup-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoFocus
                        value={otp}
                        onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
                        placeholder="Enter your code"
                        disabled={busy}
                        aria-describedby="verification-email"
                        className="auth-input h-12 rounded-lg border-auth-line bg-auth-field px-4 text-center font-mono text-xl font-semibold tracking-[0.2em] text-auth-pine placeholder:text-sm placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-auth-sage/70 focus-visible:ring-auth-coral"
                      />
                      <p id="verification-email" className="text-xs text-auth-sage">
                        Check your inbox and spam folder.
                      </p>
                    </div>
                  </div>

                  {notice && (
                    <p
                      role="status"
                      className="rounded-md bg-auth-pine/5 px-3 py-2 text-sm leading-5 text-auth-pine"
                    >
                      {notice}
                    </p>
                  )}

                  <TurnstileWidget
                    action="verify"
                    onToken={setCaptchaToken}
                    resetKey={captchaReset}
                  />

                  <Button
                    type="submit"
                    disabled={busy || !captchaToken}
                    className="auth-primary-action group h-11 w-full rounded-lg bg-auth-coral font-display font-semibold text-white shadow-none transition-all duration-200 hover:bg-auth-coral-ink active:scale-[.99] focus-visible:ring-2 focus-visible:ring-auth-pine"
                  >
                    {busy ? "Verifying…" : "Verify & continue"}
                    {!busy && (
                      <ArrowRight className="transition-transform group-hover:translate-x-1" />
                    )}
                  </Button>

                  <div className="flex flex-col items-center gap-1 border-t border-auth-line pt-3 text-center">
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => void resendCode()}
                      disabled={busy || cooldown > 0 || !captchaToken}
                      className="h-auto p-0 text-sm font-semibold text-auth-pine hover:text-auth-coral"
                    >
                      {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend verification code"}
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => {
                        setPendingVerification(false);
                        setOtp("");
                        setNotice(null);
                        setCooldown(0);
                        setCaptchaToken(null);
                        setCaptchaReset((key) => key + 1);
                      }}
                      disabled={busy}
                      className="h-auto p-0 text-xs text-auth-sage hover:text-auth-pine"
                    >
                      Back to sign up
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <form
                    key={mode}
                    className={`auth-form ${mode === "login" ? "space-y-2" : "space-y-1.5"}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submit(mode);
                    }}
                  >
                    {mode === "signup" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="full-name" className="text-sm font-medium text-auth-pine">
                          Display name
                        </Label>
                        <Input
                          id="full-name"
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your name"
                          disabled={busy}
                          className="auth-input h-11 rounded-lg border-auth-line bg-auth-field px-4 text-auth-pine placeholder:text-auth-sage/70 focus-visible:ring-auth-coral"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="email" className="text-sm font-medium text-auth-pine">
                        Email address
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        disabled={busy}
                        className="auth-input h-11 rounded-lg border-auth-line bg-auth-field px-4 text-auth-pine placeholder:text-auth-sage/70 focus-visible:ring-auth-coral"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="password" className="text-sm font-medium text-auth-pine">
                          Password
                        </Label>
                        {mode === "login" && (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => void forgotPassword()}
                            disabled={busy}
                            className="h-auto p-0 text-xs font-semibold text-auth-pine hover:text-auth-coral"
                          >
                            Forgot password?
                          </Button>
                        )}
                      </div>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete={mode === "signup" ? "new-password" : "current-password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            mode === "signup" ? "At least 8 characters" : "Your password"
                          }
                          disabled={busy}
                          className="auth-input h-11 rounded-lg border-auth-line bg-auth-field px-4 pr-12 text-auth-pine placeholder:text-auth-sage/70 focus-visible:ring-auth-coral"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setShowPassword((value) => !value)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          className="absolute right-1 top-1 size-9 text-auth-sage hover:bg-auth-pine/5 hover:text-auth-pine"
                        >
                          {showPassword ? <EyeOff /> : <Eye />}
                        </Button>
                      </div>
                      {passwordFeedback ? (
                        <div
                          className={`auth-password-feedback is-${passwordFeedback.tone}`}
                          aria-live="polite"
                        >
                          <div className="auth-password-feedback__meter" aria-hidden="true">
                            {[0, 1, 2, 3].map((segment) => (
                              <span
                                key={segment}
                                className={segment < passwordFeedback.score ? "is-filled" : ""}
                              />
                            ))}
                          </div>
                          <span>{passwordFeedback.label}</span>
                        </div>
                      ) : null}
                    </div>

                    {mode === "signup" && (
                      <div className="flex min-h-11 items-center gap-3 pt-1">
                        <Checkbox
                          id="terms-accepted"
                          checked={termsAccepted}
                          onCheckedChange={(checked) => setTermsAccepted(checked === true)}
                          aria-required="true"
                          className="size-5 rounded border-auth-line data-[state=checked]:border-auth-coral data-[state=checked]:bg-auth-coral"
                        />
                        <p className="text-sm leading-5 text-auth-sage">
                          <Label htmlFor="terms-accepted" className="cursor-pointer font-normal">
                            I agree to the
                          </Label>{" "}
                          <Link
                            to="/terms"
                            className="font-semibold text-auth-coral-ink underline underline-offset-4 hover:text-auth-coral"
                          >
                            Terms and Conditions
                          </Link>
                        </p>
                      </div>
                    )}

                    {notice && (
                      <div className="rounded-md bg-auth-pine/5 px-3 py-2 text-sm text-auth-pine">
                        <p role="status">{notice}</p>
                        {mode === "signup" && notice === existingAccountNotice && (
                          <Link
                            to="/auth"
                            search={{ mode: "login" }}
                            onClick={() => setPassword("")}
                            className="mt-1 block w-fit font-semibold underline underline-offset-4"
                          >
                            Go to login
                          </Link>
                        )}
                      </div>
                    )}

                    <TurnstileWidget
                      action={mode}
                      onToken={setCaptchaToken}
                      resetKey={captchaReset}
                    />

                    <Button
                      type="submit"
                      disabled={busy || !captchaToken || (mode === "signup" && cooldown > 0)}
                      className="auth-primary-action group mt-1 h-11 w-full rounded-lg bg-auth-coral font-display font-semibold text-white shadow-none transition-all duration-200 hover:bg-auth-coral-ink active:scale-[.99] focus-visible:ring-2 focus-visible:ring-auth-pine"
                    >
                      {busy
                        ? mode === "signup"
                          ? "Creating account…"
                          : "Signing in…"
                        : mode === "signup" && cooldown > 0
                          ? `Try again in ${cooldown}s`
                          : mode === "signup"
                            ? "Create account"
                            : "Log in"}
                      {!busy && (
                        <ArrowRight className="transition-transform group-hover:translate-x-1" />
                      )}
                    </Button>
                  </form>

                  <div className="my-2 flex items-center gap-3 text-xs text-auth-sage">
                    <span className="h-px flex-1 bg-auth-line" />
                    or continue with
                    <span className="h-px flex-1 bg-auth-line" />
                  </div>
                  <Button
                    variant="outline"
                    className="auth-secondary-action h-11 w-full rounded-lg border-auth-line bg-transparent font-semibold text-auth-pine shadow-none transition-colors duration-150 hover:border-auth-pine hover:bg-auth-pine/5 hover:text-auth-pine"
                    disabled={busy}
                    onClick={() => void google()}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 fill-current">
                      <path d="M21.35 12.21c0-.68-.06-1.36-.18-2.02H12v3.82h5.24a4.48 4.48 0 0 1-1.94 2.94v2.44h3.14c1.84-1.7 2.91-4.2 2.91-7.18Z" />
                      <path d="M12 21.5c2.62 0 4.82-.87 6.44-2.35l-3.14-2.44c-.87.58-1.98.94-3.3.94a5.88 5.88 0 0 1-5.53-4.08H3.23v2.51A9.73 9.73 0 0 0 12 21.5Z" />
                      <path d="M6.47 13.57a5.93 5.93 0 0 1 0-3.14V7.92H3.23a9.73 9.73 0 0 0 0 8.16l3.24-2.51Z" />
                      <path d="M12 6.35c1.43 0 2.71.49 3.72 1.47l2.79-2.79A9.35 9.35 0 0 0 12 2.5a9.73 9.73 0 0 0-8.77 5.42l3.24 2.51A5.88 5.88 0 0 1 12 6.35Z" />
                    </svg>
                    Continue with Google
                  </Button>
                  <p className="mt-2 border-t border-auth-line pt-2 text-center text-sm text-auth-sage">
                    {mode === "signup" ? "Already have an account?" : "New to Get Project Helper?"}{" "}
                    <Link
                      to="/auth"
                      search={{ mode: mode === "signup" ? "login" : "signup" }}
                      className="font-bold text-auth-pine underline decoration-auth-coral underline-offset-4 transition-colors hover:text-auth-coral"
                    >
                      {mode === "signup" ? "Log in" : "Create an account"}
                    </Link>
                  </p>
                </>
              )}
            </div>
          </section>
          <p className="auth-login-note mt-2 text-center text-xs leading-5 text-auth-mist">
            By continuing, you agree to use Get Project Helper responsibly.
          </p>
        </div>
      </section>
    </main>
  );
}

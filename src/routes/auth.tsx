import brandMark from "@/assets/mentor-mark.png";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { AuthCodeInput } from "@/components/auth-code-input";
import { AuthJourneyPreview } from "@/components/auth-journey-preview";
import { NewPasswordGuidance } from "@/components/new-password-guidance";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MaterialIcon } from "@/components/material-icon";
import { useAuth } from "@/hooks/use-auth";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { isPasswordRecoveryPending } from "@/lib/password-recovery";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { submitVerifiedAuth } from "@/lib/turnstile.functions";
import { PASSWORD_MAX_LENGTH } from "@/lib/password-policy";

const searchSchema = z.object({
  mode: z.enum(["login", "signup", "forgot"]).default("login").catch("login"),
});

type AuthView = "login" | "signup" | "otp" | "forgot" | "forgot-sent";

const VIEW_COPY: Record<AuthView, { title: string; body: string; action: string; busy: string }> = {
  login: {
    title: "Log in",
    body: "Welcome back. Pick up your project where you left it.",
    action: "Log in",
    busy: "Logging in…",
  },
  signup: {
    title: "Create your account",
    body: "Free to start. Your first project can be ready in minutes.",
    action: "Create account",
    busy: "Creating account…",
  },
  otp: { title: "Check your email", body: "", action: "Verify email", busy: "Verifying…" },
  forgot: {
    title: "Reset your password",
    body: "Enter the email you signed up with and we will send you a link to choose a new password.",
    action: "Send reset link",
    busy: "Sending…",
  },
  "forgot-sent": { title: "Check your inbox", body: "", action: "", busy: "" },
};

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
  const [forgotSent, setForgotSent] = useState(false);
  const isLocalPreview =
    typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
  // Decided after hydration so the server and browser render the same markup.
  const [showLocalNote, setShowLocalNote] = useState(false);
  useEffect(() => setShowLocalNote(isLocalPreview), [isLocalPreview]);

  useEffect(() => {
    if (!loading && session) {
      void navigate({
        to: isPasswordRecoveryPending() ? "/reset-password" : "/welcome",
        replace: true,
      });
    }
  }, [loading, session, navigate]);

  useEffect(() => {
    setPendingVerification(false);
    setOtp("");
    setForgotSent(false);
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
      setNotice(
        `We sent a new verification code to ${email.trim()}. Check your inbox and spam folder.`,
      );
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
      toast.error("Enter a valid email address.");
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
      setForgotSent(true);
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

  const view: AuthView =
    mode === "forgot"
      ? forgotSent
        ? "forgot-sent"
        : "forgot"
      : pendingVerification
        ? "otp"
        : mode;

  return (
    <main
      className={`auth-stage relative isolate grid min-h-dvh w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)] overflow-x-clip font-sans lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] ${mode === "login" ? "auth-login-compact" : "auth-signup-compact"}`}
    >
      <div className="auth-motion-field" aria-hidden="true">
        <span className="auth-motion-field__orbit auth-motion-field__orbit--blue" />
        <span className="auth-motion-field__orbit auth-motion-field__orbit--orange" />
        <span className="auth-motion-field__spark auth-motion-field__spark--blue" />
        <span className="auth-motion-field__spark auth-motion-field__spark--orange" />
      </div>
      <section
        className="auth-promise relative hidden min-w-0 overflow-hidden px-10 py-10 text-auth-pine lg:flex lg:flex-col xl:px-[clamp(3rem,8vw,9rem)]"
        aria-label="Project Helper overview"
      >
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
        <div className="auth-promise-copy relative z-10 my-auto max-w-2xl py-10">
          <p
            className="auth-rise workspace-dashboard__eyebrow"
            style={{ "--rise": 0 } as CSSProperties}
          >
            Idea to finished project
          </p>
          <h1
            className="auth-rise mt-3 max-w-[14ch] font-display text-[clamp(2.25rem,3.6vw,3.75rem)] font-semibold leading-[1.02] tracking-[-.065em] text-auth-pine"
            style={{ "--rise": 1 } as CSSProperties}
          >
            Your whole project, built in minutes.
          </h1>
          <p
            className="auth-rise mt-4 max-w-lg text-base leading-7 text-auth-mist"
            style={{ "--rise": 2 } as CSSProperties}
          >
            Type an idea. Get the roadmap, working code and documentation, end to end, ready to
            download and present.
          </p>
          <div className="auth-rise mt-9" style={{ "--rise": 3 } as CSSProperties}>
            <AuthJourneyPreview />
          </div>
        </div>
      </section>

      <section className="relative flex min-h-0 min-w-0 items-center justify-center px-5 py-10 sm:px-8 lg:px-10">
        <div className="auth-entrance relative w-full min-w-0 max-w-[400px]">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <Link to="/" className="flex items-center gap-2.5">
              <img
                src={brandMark}
                alt=""
                width={512}
                height={512}
                className="size-7 rounded-lg object-cover"
              />
              <span className="font-display text-base font-semibold tracking-[-.03em] text-auth-pine">
                GetProjectHelper
              </span>
            </Link>
            <Link to="/" className="text-sm font-medium text-auth-sage hover:text-auth-pine">
              Back to home
            </Link>
          </div>

          {(view === "otp" || view === "forgot" || view === "forgot-sent") && (
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                if (view === "otp") {
                  setPendingVerification(false);
                  setOtp("");
                } else {
                  void navigate({ to: "/auth", search: { mode: "login" } });
                }
              }}
              className="auth-back mb-8"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {view === "otp" ? "Change email" : "Back to log in"}
            </button>
          )}

          <section aria-labelledby="auth-heading" className="text-auth-pine">
            <header className="mb-8">
              <h2
                id="auth-heading"
                className="font-display text-[30px] font-semibold leading-tight tracking-[-0.045em]"
              >
                {VIEW_COPY[view].title}
              </h2>
              <p className="mt-2 text-[15px] leading-6 text-auth-mist">
                {view === "otp" ? (
                  <>
                    Enter the code we sent to <strong className="auth-email">{email}</strong>. It
                    expires in 10 minutes.
                  </>
                ) : view === "forgot-sent" ? (
                  <>
                    If an account exists for <strong className="auth-email">{email}</strong>, a
                    reset link is on its way. Open it to choose a new password.
                  </>
                ) : (
                  VIEW_COPY[view].body
                )}
              </p>
            </header>

            {view === "forgot-sent" ? (
              <div className="space-y-3">
                <p className="text-sm leading-6 text-auth-sage">
                  Nothing after a few minutes? Check your spam folder, or send it again.
                </p>
                <TurnstileWidget action="login" onToken={setCaptchaToken} resetKey={captchaReset} />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void forgotPassword()}
                  disabled={busy || !captchaToken}
                  className="auth-secondary h-11 w-full"
                >
                  {busy ? "Sending…" : "Send the link again"}
                </Button>
              </div>
            ) : (
              <form
                key={view}
                className="auth-form space-y-5"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  if (view === "forgot") void forgotPassword();
                  else if (view === "otp") void verifyEmail();
                  else void submit(mode === "signup" ? "signup" : "login");
                }}
              >
                {view === "signup" && (
                  <div className="auth-field">
                    <Label htmlFor="full-name">Your name</Label>
                    <Input
                      id="full-name"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      disabled={busy}
                      className="auth-input"
                    />
                  </div>
                )}

                {view === "otp" ? (
                  <div className="auth-field">
                    <Label htmlFor="signup-otp">Verification code</Label>
                    <AuthCodeInput
                      id="signup-otp"
                      value={otp}
                      onChange={setOtp}
                      disabled={busy}
                      describedBy="signup-otp-hint"
                    />
                    <p id="signup-otp-hint" className="auth-hint">
                      Can't find it? Check your spam folder.
                    </p>
                  </div>
                ) : (
                  <div className="auth-field">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      disabled={busy}
                      autoFocus={view === "forgot"}
                      className="auth-input"
                    />
                  </div>
                )}

                {(view === "login" || view === "signup") && (
                  <div className="auth-field">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="password">Password</Label>
                      {view === "login" && (
                        <Link
                          to="/auth"
                          search={{ mode: "forgot" }}
                          className="text-sm font-medium text-auth-coral-ink hover:underline underline-offset-4"
                        >
                          Forgot password?
                        </Link>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={view === "signup" ? "new-password" : "current-password"}
                        aria-describedby={view === "signup" ? "auth-password-hint" : undefined}
                        value={password}
                        maxLength={PASSWORD_MAX_LENGTH}
                        onChange={(e) => setPassword(e.target.value)}
                        disabled={busy}
                        className="auth-input pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                        className="auth-eye"
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    {view === "signup" && (
                      <NewPasswordGuidance id="auth-password-hint" password={password} />
                    )}
                  </div>
                )}

                {view === "signup" && (
                  <div className="flex items-start gap-3">
                    <Checkbox
                      id="terms-accepted"
                      checked={termsAccepted}
                      onCheckedChange={(checked) => setTermsAccepted(checked === true)}
                      aria-required="true"
                      className="mt-0.5 size-[18px] rounded-[5px] border-auth-line data-[state=checked]:border-auth-coral data-[state=checked]:bg-auth-coral"
                    />
                    <p className="text-sm leading-6 text-auth-mist">
                      <Label htmlFor="terms-accepted" className="cursor-pointer font-normal">
                        I agree to the
                      </Label>{" "}
                      <Link
                        to="/terms"
                        className="font-medium text-auth-pine underline underline-offset-4 hover:text-auth-coral-ink"
                      >
                        Terms and Conditions
                      </Link>
                    </p>
                  </div>
                )}

                <TurnstileWidget
                  action={view === "otp" ? "verify" : view === "signup" ? "signup" : "login"}
                  onToken={setCaptchaToken}
                  resetKey={captchaReset}
                />

                {notice && (
                  <div role="status" className="auth-notice">
                    {notice}
                    {view !== "login" && notice === existingAccountNotice && (
                      <Link
                        to="/auth"
                        search={{ mode: "login" }}
                        onClick={() => setPassword("")}
                        className="mt-1 block w-fit font-semibold underline underline-offset-4"
                      >
                        Go to log in
                      </Link>
                    )}
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !captchaToken ||
                    (view === "otp" && !/^\d{6,8}$/.test(otp)) ||
                    (view === "signup" && cooldown > 0)
                  }
                  className="auth-primary h-11 w-full"
                >
                  {busy && (
                    <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                  )}
                  {busy
                    ? VIEW_COPY[view].busy
                    : view === "signup" && cooldown > 0
                      ? `Try again in ${cooldown}s`
                      : VIEW_COPY[view].action}
                </Button>

                {view === "otp" && (
                  <p className="text-center text-sm text-auth-sage">
                    Didn't get a code?{" "}
                    <button
                      type="button"
                      onClick={() => void resendCode()}
                      disabled={busy || cooldown > 0 || !captchaToken}
                      className="font-medium text-auth-pine underline underline-offset-4 disabled:cursor-not-allowed disabled:text-auth-sage disabled:no-underline"
                    >
                      {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                    </button>
                  </p>
                )}
              </form>
            )}

            {(view === "login" || view === "signup") && (
              <>
                {showLocalNote ? (
                  <p className="mt-6 text-center text-xs leading-5 text-auth-sage">
                    Google sign-in works on the published site.{" "}
                    <Link
                      to="/dashboard"
                      className="font-medium text-auth-pine underline underline-offset-4"
                    >
                      Preview the workspace
                    </Link>
                  </p>
                ) : (
                  <>
                    <div className="my-6 flex items-center gap-3 text-xs text-auth-sage">
                      <span className="h-px flex-1 bg-auth-line" />
                      or
                      <span className="h-px flex-1 bg-auth-line" />
                    </div>
                    <Button
                      variant="outline"
                      className="auth-secondary h-11 w-full"
                      disabled={busy}
                      onClick={() => void google()}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
                        <path
                          fill="#4285F4"
                          d="M21.35 12.21c0-.68-.06-1.36-.18-2.02H12v3.82h5.24a4.48 4.48 0 0 1-1.94 2.94v2.44h3.14c1.84-1.7 2.91-4.2 2.91-7.18Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 21.5c2.62 0 4.82-.87 6.44-2.35l-3.14-2.44c-.87.58-1.98.94-3.3.94a5.88 5.88 0 0 1-5.53-4.08H3.23v2.51A9.73 9.73 0 0 0 12 21.5Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M6.47 13.57a5.93 5.93 0 0 1 0-3.14V7.92H3.23a9.73 9.73 0 0 0 0 8.16l3.24-2.51Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 6.35c1.43 0 2.71.49 3.72 1.47l2.79-2.79A9.35 9.35 0 0 0 12 2.5a9.73 9.73 0 0 0-8.77 5.42l3.24 2.51A5.88 5.88 0 0 1 12 6.35Z"
                        />
                      </svg>
                      Continue with Google
                    </Button>
                  </>
                )}
                <p className="mt-8 text-center text-sm text-auth-mist">
                  {view === "signup" ? "Already have an account?" : "New to GetProjectHelper?"}{" "}
                  <Link
                    to="/auth"
                    search={{ mode: view === "signup" ? "login" : "signup" }}
                    className="font-semibold text-auth-pine underline underline-offset-4 hover:text-auth-coral-ink"
                  >
                    {view === "signup" ? "Log in" : "Create an account"}
                  </Link>
                </p>
              </>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}

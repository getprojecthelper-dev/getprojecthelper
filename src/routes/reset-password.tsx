import { ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";
import brandMark from "@/assets/mentor-mark.webp";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { NewPasswordGuidance } from "@/components/new-password-guidance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import {
  clearPasswordRecoveryPending,
  isPasswordRecoveryPending,
  markPasswordRecoveryPending,
} from "@/lib/password-recovery";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password — GetProjectHelper" },
      { name: "description", content: "Choose a new password for your GetProjectHelper account." },
      { property: "og:title", content: "Reset password — GetProjectHelper" },
      { property: "og:description", content: "Choose a new password for your account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [validRecovery, setValidRecovery] = useState(false);

  useEffect(() => {
    let active = true;
    const checkRecovery = async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const query = new URLSearchParams(window.location.search);
      const recoveryHint = hash.get("type") === "recovery" || query.get("type") === "recovery";
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      const valid = Boolean(data.session) && (recoveryHint || isPasswordRecoveryPending());
      setValidRecovery(valid);
      if (valid) markPasswordRecoveryPending();
      else if (!data.session) clearPasswordRecoveryPending();
      setChecking(false);
    };
    void checkRecovery();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || event !== "PASSWORD_RECOVERY") return;
      markPasswordRecoveryPending();
      setValidRecovery(Boolean(session));
      setChecking(false);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const mismatch = confirm.length > 0 && confirm !== password.slice(0, confirm.length);

  const submit = async () => {
    if (password !== confirm) {
      toast.error("The two passwords do not match.");
      return;
    }
    const parsed = z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
      .max(PASSWORD_MAX_LENGTH, `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`)
      .safeParse(password);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Invalid password");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: parsed.data });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    clearPasswordRecoveryPending();
    toast.success("Password updated.");
    void navigate({ to: "/welcome", replace: true });
  };

  return (
    <main className="auth-stage flex min-h-dvh flex-col px-5 py-8 sm:px-8">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <img
            src={brandMark}
            alt=""
            width={32}
            height={32}
            className="size-7 rounded-lg object-cover"
          />
          <span className="font-display text-base font-semibold tracking-[-.03em] text-auth-pine">
            GetProjectHelper
          </span>
        </Link>
      </header>
      <section
        aria-labelledby="reset-heading"
        className="auth-entrance mx-auto my-auto w-full max-w-[400px] py-12 text-auth-pine"
      >
        {!checking && !validRecovery && (
          <Link to="/auth" search={{ mode: "login" }} replace className="auth-back mb-8">
            <ArrowLeft className="size-4" aria-hidden="true" /> Back to log in
          </Link>
        )}
        <h1
          id="reset-heading"
          className="font-display text-[30px] font-semibold leading-tight tracking-[-0.045em]"
        >
          {checking
            ? "Checking your link"
            : validRecovery
              ? "Choose a new password"
              : "This link has expired"}
        </h1>
        <p
          className="mt-2 text-[15px] leading-6 text-auth-mist"
          role={checking ? "status" : undefined}
        >
          {checking ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> One moment…
            </span>
          ) : validRecovery ? (
            "You will use it the next time you log in."
          ) : (
            "Reset links work once and expire after a while. Request a new one and use the latest email."
          )}
        </p>
        {!checking && !validRecovery && (
          <Button asChild className="auth-primary mt-8 h-11 w-full">
            <Link to="/auth" search={{ mode: "forgot" }} replace>
              Send a new reset link
            </Link>
          </Button>
        )}
        {!checking && validRecovery && (
          <form
            className="auth-form mt-8 space-y-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void submit();
            }}
          >
            <div className="auth-field">
              <Label htmlFor="new-password">New password</Label>
              <div className="relative">
                <Input
                  id="new-password"
                  type={visible ? "text" : "password"}
                  autoComplete="new-password"
                  aria-describedby="reset-password-hint"
                  value={password}
                  maxLength={PASSWORD_MAX_LENGTH}
                  disabled={busy}
                  autoFocus
                  className="auth-input pr-11"
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  aria-pressed={visible}
                  aria-controls="new-password"
                  className="auth-eye"
                  onClick={() => setVisible((current) => !current)}
                >
                  {visible ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <NewPasswordGuidance id="reset-password-hint" password={password} />
            </div>
            <div className="auth-field">
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input
                id="confirm-password"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                aria-invalid={mismatch || undefined}
                aria-describedby={mismatch ? "confirm-hint" : undefined}
                value={confirm}
                maxLength={PASSWORD_MAX_LENGTH}
                disabled={busy}
                className="auth-input"
                onChange={(event) => setConfirm(event.target.value)}
              />
              {mismatch && (
                <p id="confirm-hint" className="text-[13px] leading-5 text-[#b91c1c]">
                  Passwords do not match yet.
                </p>
              )}
            </div>
            <Button
              type="submit"
              className="auth-primary h-11 w-full"
              disabled={busy || !password || password !== confirm}
            >
              {busy && <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />}
              {busy ? "Saving…" : "Save new password"}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}

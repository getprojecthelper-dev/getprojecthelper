import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { getTurnstileSiteKey } from "@/lib/turnstile.functions";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** Renders the Cloudflare check. Change `resetKey` to get a fresh token after each submit. */
export function TurnstileWidget({
  action,
  onToken,
  resetKey = 0,
  quiet = false,
}: {
  action: "login" | "signup" | "verify" | "contact" | "issue" | "grievance" | "search";
  onToken: (token: string | null) => void;
  resetKey?: number;
  /** Stays hidden unless the visitor has to do something. */
  quiet?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const [widgetError, setWidgetError] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const cb = useRef(onToken);
  cb.current = onToken;
  const { data, isError } = useQuery({
    queryKey: ["turnstile-site-key"],
    queryFn: () => getTurnstileSiteKey(),
    staleTime: Infinity,
  });
  const siteKey = data?.siteKey;

  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let id: string | undefined;
    let cancelled = false;
    cb.current(null);
    setWidgetError(false);
    void loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return;
        id = window.turnstile.render(ref.current, {
          sitekey: siteKey,
          action,
          size: "flexible",
          theme: "light",
          ...(quiet ? { appearance: "interaction-only" } : {}),
          callback: (t: string) => {
            setWidgetError(false);
            cb.current(t);
          },
          "expired-callback": () => cb.current(null),
          "timeout-callback": () => cb.current(null),
          "error-callback": () => {
            setWidgetError(true);
            cb.current(null);
          },
        });
        widgetId.current = id;
      })
      .catch(() => {
        if (!cancelled) {
          setWidgetError(true);
          cb.current(null);
        }
      });
    return () => {
      cancelled = true;
      if (id !== undefined) window.turnstile?.remove(id);
      widgetId.current = undefined;
    };
  }, [siteKey, action, retryAttempt, quiet]);

  useEffect(() => {
    cb.current(null);
    setWidgetError(false);
    if (widgetId.current !== undefined) window.turnstile?.reset(widgetId.current);
  }, [resetKey]);

  return (
    <div>
      <div ref={ref} className={quiet ? "w-full" : "min-h-[65px] w-full"} />
      {(isError || data?.siteKey === "" || widgetError) && (
        <div role="alert" className="mt-2 text-sm text-muted-foreground">
          <p>Human verification could not load. Check your connection and try again.</p>
          <button
            type="button"
            className="mt-1 font-semibold text-foreground underline underline-offset-4"
            onClick={() => setRetryAttempt((attempt) => attempt + 1)}
          >
            Retry verification
          </button>
        </div>
      )}
    </div>
  );
}

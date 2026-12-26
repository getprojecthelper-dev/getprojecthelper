import type { Session, User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useRouterState, type AnyRouter } from "@tanstack/react-router";
import {
  clearPasswordRecoveryPending,
  isPasswordRecoveryPending,
  markPasswordRecoveryPending,
} from "@/lib/password-recovery";

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  loading: true,
});

function pendingProjectPick() {
  if (typeof window === "undefined") return null;
  try {
    const pick = window.sessionStorage.getItem("gph:pending-pick");
    return pick?.trim() ? pick : null;
  } catch {
    return null;
  }
}

function navigateAfterAuth(router: AnyRouter, replace: boolean) {
  const pick = pendingProjectPick();
  const options = replace ? { replace: true } : {};
  if (pick) {
    void router.navigate({ to: "/new-project", search: { pick }, ...options });
  } else {
    void router.navigate({ to: "/welcome", ...options });
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        markPasswordRecoveryPending();
        if (router.state.location.pathname !== "/reset-password") {
          void router.navigate({ to: "/reset-password", replace: true });
        }
      }
      if (event === "SIGNED_OUT") clearPasswordRecoveryPending();
      setSession(next);
      setLoading(false);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        void router.invalidate();
        if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
      }
      if (event === "SIGNED_IN") {
        // Leave public pages accessible, except when a saved idea is waiting
        // for the visitor to finish signing in (including an OAuth return).
        const path = router.state.location.pathname;
        const hasPendingPick = pendingProjectPick() !== null;
        if (
          !isPasswordRecoveryPending() &&
          (path === "/auth" || (path === "/" && hasPendingPick))
        ) {
          navigateAfterAuth(router, false);
        }
      }
    });

    // The persisted session is already available locally. Read it first so the
    // app can paint and route without waiting for an auth-server round trip.
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setSession(error ? null : data.session);
      setLoading(false);
      if (error || !data.session) clearPasswordRecoveryPending();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      clearPasswordRecoveryPending();
      return;
    }

    if (isPasswordRecoveryPending()) {
      if (pathname !== "/reset-password") {
        void router.navigate({ to: "/reset-password", replace: true });
      }
      return;
    }

    // The login page is unnecessary with a session; the homepage stays public
    // unless an idea was picked just before sign-in and is ready to restore.
    if (pathname === "/auth" || (pathname === "/" && pendingProjectPick())) {
      navigateAfterAuth(router, true);
    }
  }, [loading, pathname, router, session]);

  const value = useMemo(
    () => ({ session, user: session?.user ?? null, loading }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

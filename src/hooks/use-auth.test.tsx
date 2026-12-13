import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";

const state = vi.hoisted(() => ({
  path: "/",
  effects: [] as Array<() => unknown>,
  navigate: vi.fn(),
  invalidate: vi.fn(),
  invalidateQueries: vi.fn(),
  pendingRecovery: false,
  listener: undefined as ((event: string, session: Session | null) => void) | undefined,
  session: { user: { id: "test-user" } } as Session,
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useEffect: (effect: () => unknown) => state.effects.push(effect),
    useMemo: (factory: () => unknown) => factory(),
    useState: (initial: unknown) => [initial === true ? false : state.session, vi.fn()],
  };
});
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidateQueries }),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({
    state: { location: { pathname: state.path } },
    navigate: state.navigate,
    invalidate: state.invalidate,
  }),
  useRouterState: () => state.path,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: {
    onAuthStateChange: (listener: typeof state.listener) => {
      state.listener = listener;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
    getSession: async () => ({ data: { session: state.session }, error: null }),
  } },
}));
vi.mock("@/lib/password-recovery", () => ({
  isPasswordRecoveryPending: () => state.pendingRecovery,
  markPasswordRecoveryPending: () => { state.pendingRecovery = true; },
  clearPasswordRecoveryPending: () => { state.pendingRecovery = false; },
}));

import { AuthProvider } from "./use-auth";

function runProvider(path: string) {
  state.path = path;
  AuthProvider({ children: null });
  for (const effect of state.effects) effect();
}

describe("signed-in navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.effects = [];
    state.listener = undefined;
    state.pendingRecovery = false;
  });

  it.each(["/", "/pricing", "/premade", "/welcome"])(
    "keeps %s accessible after session hydration and SIGNED_IN events",
    (path) => {
      runProvider(path);
      state.listener?.("SIGNED_IN", state.session);
      expect(state.navigate).not.toHaveBeenCalled();
    },
  );

  it("redirects an existing session away from the login page", () => {
    runProvider("/auth");
    expect(state.navigate).toHaveBeenCalledWith({ to: "/welcome", replace: true });
  });

  it("redirects a new login from the login page", () => {
    runProvider("/auth");
    state.navigate.mockClear();
    state.listener?.("SIGNED_IN", state.session);
    expect(state.navigate).toHaveBeenCalledWith({ to: "/welcome" });
  });

  it("prioritizes password recovery over workspace redirects", () => {
    state.pendingRecovery = true;
    runProvider("/auth");
    state.listener?.("SIGNED_IN", state.session);
    expect(state.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/reset-password", replace: true });
  });
});
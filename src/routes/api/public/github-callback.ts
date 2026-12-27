import { createFileRoute } from "@tanstack/react-router";

/**
 * GitHub returns here after sign-in. The values are renamed before the app opens,
 * because the account client treats `code` and `error_description` in a page
 * address as its own sign-in and could sign the student out.
 */
export const Route = createFileRoute("/api/public/github-callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const from = new URL(request.url).searchParams;
        const to = new URLSearchParams();
        const code = from.get("code");
        const state = from.get("state");
        if (code && state) {
          to.set("gh_code", code.slice(0, 200));
          to.set("gh_state", state.slice(0, 2000));
        } else {
          to.set("gh_denied", "1");
        }
        return new Response(null, {
          status: 302,
          headers: {
            Location: `/github?${to}`,
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
          },
        });
      },
    },
  },
});

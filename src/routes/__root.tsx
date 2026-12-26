import { MaintenanceGate } from "@/components/maintenance-gate";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AuthProvider } from "../hooks/use-auth";
import { Toaster } from "../components/ui/sonner";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "GetProjectHelper | AI Project Workspace & Builder" },
      {
        name: "description",
        content:
          "Turn an idea or job description into a guided project plan, code workspace and documentation. Explore research tools and ready-made projects.",
      },
      { property: "og:title", content: "GetProjectHelper | AI Project Workspace & Builder" },
      {
        property: "og:description",
        content:
          "Turn an idea or job description into a guided project plan, code workspace and documentation. Explore research tools and ready-made projects.",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "GetProjectHelper" },
      { name: "twitter:card", content: "summary" },
      { name: "google-site-verification", content: "4AeM5-UuNkYo-z5rmQe8tum4__dV7MiX0QwUw_DO14U" },
      { name: "twitter:title", content: "GetProjectHelper | AI Project Workspace & Builder" },
      { name: "twitter:description", content: "Turn an idea or job description into a guided project plan, code workspace and documentation. Explore research tools and ready-made projects." },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        id: "brand-fonts",
        media: "print",
        href: "https://fonts.googleapis.com/css2?family=Sora:wght@300..700&family=Manrope:wght@300..700&family=Poppins:wght@400;500;600&display=swap",
      },
      {
        rel: "stylesheet",
        id: "icon-fonts",
        media: "print",
        href: "https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400,0..1,0&display=block",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          "@id": "https://www.getprojecthelper.com/#organization",
          name: "GetProjectHelper",
          url: "https://www.getprojecthelper.com",
          logo: "https://www.getprojecthelper.com/favicon.png",
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          "@id": "https://www.getprojecthelper.com/#website",
          name: "GetProjectHelper",
          url: "https://www.getprojecthelper.com",
          publisher: { "@id": "https://www.getprojecthelper.com/#organization" },
          inLanguage: "en",
          description:
            "Turn an idea or job description into a guided project plan, code workspace and documentation. Explore research tools and ready-made projects.",
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    // Fetch optional font styles early, but never hold the first paint for them.
    const cleanups = ["brand-fonts", "icon-fonts"].map((id) => {
      const link = document.getElementById(id);
      if (!(link instanceof HTMLLinkElement)) return () => {};
      const activate = () => { link.media = "all"; };
      if (link.sheet) activate();
      else link.addEventListener("load", activate, { once: true });
      return () => link.removeEventListener("load", activate);
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return (
    <html lang="en" style={{ colorScheme: "light" }}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <MaintenanceGate>
          <Outlet />
        </MaintenanceGate>
        <Toaster richColors position="top-right" />
      </AuthProvider>
    </QueryClientProvider>
  );
}

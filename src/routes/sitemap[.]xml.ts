import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const BASE_URL = "https://www.getprojecthelper.com";
const INDEXABLE_PATHS = [
  "/",
  "/how-it-works",
  "/pricing",
  "/about-us",
  "/help-center",
  "/contact",
  "/privacy",
  "/terms",
  "/refund-policy",
] as const;

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const urls = INDEXABLE_PATHS.map(
          (path) => `  <url>\n    <loc>${BASE_URL}${path}</loc>\n  </url>`,
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});

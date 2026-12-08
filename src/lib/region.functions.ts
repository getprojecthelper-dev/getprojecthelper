import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { currencyForCountry, visitorCountryFromHeaders, type CurrencyCode } from "@/lib/pricing";

export interface VisitorRegion {
  country: string | null;
  currency: CurrencyCode;
  source: "edge" | "unknown";
}

/** Resolve the visitor's country from trusted platform geo headers. */
export const getVisitorRegion = createServerFn({ method: "GET" }).handler(
  async (): Promise<VisitorRegion> => {
    let country: string | null = null;
    try {
      country = visitorCountryFromHeaders(getRequest().headers);
    } catch {
      // No request context (prerender) — fall back to the default currency.
    }
    return {
      country,
      currency: currencyForCountry(country),
      source: country ? "edge" : "unknown",
    };
  },
);

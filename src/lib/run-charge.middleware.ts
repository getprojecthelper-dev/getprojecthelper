import { createMiddleware } from "@tanstack/react-start";

import { CHARGE_HEADER, rememberCharge } from "@/lib/run-charge";

/** Sends the total charge of an action back with its reply, also when the action fails part-way. */
export const reportRunCharge = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    let credits = 0;
    const readCharge: typeof fetch = async (input, init) => {
      const response = await fetch(input, init);
      credits = Number(response.headers.get(CHARGE_HEADER)) || 0;
      return response;
    };
    try {
      const done = await next({ fetch: readCharge });
      rememberCharge((done as { result?: unknown }).result, credits);
      return done;
    } catch (error) {
      rememberCharge(error, credits);
      throw error;
    }
  })
  .server(async ({ next }) => {
    try {
      return await next();
    } finally {
      const { runCharge } = await import("@/lib/run-charge.server");
      const credits = runCharge();
      if (credits !== undefined) {
        const { setResponseHeader } = await import("@tanstack/react-start/server");
        setResponseHeader(CHARGE_HEADER, String(Number(credits.toFixed(2))));
      }
    }
  });

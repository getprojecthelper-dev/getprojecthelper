import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    environment: "node",
    include: [
      "src/lib/checkout-contact.test.ts",
      "src/lib/plans.test.ts",
      "src/lib/premade.functions.test.ts",
      "src/lib/plans.functions.test.ts",
      "src/lib/premade-listings.functions.test.ts",
      "src/lib/payment-rules.test.ts",
      "src/lib/razorpay.server.test.ts",
      "src/lib/razorpay.functions.test.ts",
      "src/lib/turnstile.server.test.ts",
      "src/lib/turnstile.functions.test.ts",
      "src/lib/signup-email.test.tsx",
      "src/lib/reference-audit.test.ts",
    ],
  },
});

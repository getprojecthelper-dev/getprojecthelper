import { describe, expect, it } from "vitest";
import { checkoutContact } from "./checkout-contact";

describe("checkout contact isolation", () => {
  it("starts a different account with its own email and a blank phone", () => {
    const first = checkoutContact("first@example.com");
    first.prefill.contact = "+12025550123";
    expect(checkoutContact("second@example.com").prefill).toEqual({ email: "second@example.com", contact: "" });
  });
  it("does not reuse an email when the current account has none", () => {
    checkoutContact("first@example.com");
    expect(checkoutContact().prefill).toEqual({ email: "", contact: "" });
  });
  it("disables saving cards and keeps phone and email editable", () => {
    expect(checkoutContact().remember_customer).toBe(false);
    expect(checkoutContact().readonly).toEqual({ email: false, contact: false });
  });
});

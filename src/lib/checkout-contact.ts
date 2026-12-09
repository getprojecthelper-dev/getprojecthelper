/** Only prefill the current account's email; never supply a remembered phone. */
export function checkoutContact(email?: string) {
  return {
    prefill: { email: email ?? "", contact: "" },
    remember_customer: false,
    readonly: { email: false, contact: false },
  };
}

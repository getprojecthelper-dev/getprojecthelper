/** What each AI action really cost, kept with that action's own result so runs never mix. */
export const CHARGE_HEADER = "x-credits-charged";

const charges = new WeakMap<object, number>();
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

export function rememberCharge(outcome: unknown, credits: number) {
  if (isObject(outcome)) charges.set(outcome, credits);
}

/** Credits charged for the action that returned this result, or failed with this error. */
export const chargeOf = (outcome: unknown) =>
  isObject(outcome) ? (charges.get(outcome) ?? null) : null;

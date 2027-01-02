import { describe, expect, it, vi } from "vitest";
import { rememberCharge } from "@/lib/run-charge";
import { creditMeter, withMeter } from "./credit-meter";

const run =
  (credits: number, wait: Promise<void>, fail = false) =>
  async () => {
    await wait;
    const outcome = fail ? new Error("stopped") : { ok: true };
    rememberCharge(outcome, credits);
    if (fail) throw outcome;
    return outcome;
  };

describe("credit meter", () => {
  it("shows the charge of the action on show, not of another that ends first", async () => {
    let endOld = () => {};
    let endNew = () => {};
    const old = withMeter("find_papers", run(2, new Promise<void>((r) => (endOld = r))))();
    const step = withMeter("generate_section", run(13.4, new Promise<void>((r) => (endNew = r))))();
    endOld();
    await old;
    expect(creditMeter.get()).toMatchObject({ active: true, label: "Writing this step" });
    endNew();
    await step;
    expect(creditMeter.get()).toMatchObject({
      active: false,
      spent: 13.4,
      label: "Writing this step",
    });
  });

  it("still shows what was charged when an action fails part-way", async () => {
    await expect(withMeter("generate_section", run(6, Promise.resolve(), true))()).rejects.toThrow(
      "stopped",
    );
    expect(creditMeter.get()).toMatchObject({ active: false, spent: 6 });
    expect(creditMeter.get().finishedAt).not.toBeNull();
  });
});

vi.mock("@/lib/utils", () => ({ cn: () => "" }));

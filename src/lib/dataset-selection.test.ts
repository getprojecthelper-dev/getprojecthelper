import { describe, expect, it } from "vitest";
import { canContinueWithoutDataset } from "./dataset";

describe("continuing without a dataset", () => {
  it("allows an empty settled search to be skipped", () => {
    expect(canContinueWithoutDataset([], null, false)).toBe(true);
  });

  it("does not skip while loading, before results arrive, or when datasets exist", () => {
    expect(canContinueWithoutDataset([], null, true)).toBe(false);
    expect(canContinueWithoutDataset(null, null, false)).toBe(false);
    expect(canContinueWithoutDataset([{ name: "Iris" }], null, false)).toBe(false);
  });

  it("keeps a selected dataset as the reason to continue", () => {
    expect(canContinueWithoutDataset([], { name: "Iris" }, false)).toBe(false);
  });
});

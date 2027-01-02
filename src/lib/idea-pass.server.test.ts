import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({}));

import { createIdeaPass, IDEA_PASS_SECONDS, isIdeaPassValid } from "./idea-pass.server";

const NOW = 1_800_000_000_000;

describe("idea search pass", () => {
  it("is accepted for the visitor it was issued to", async () => {
    const pass = await createIdeaPass("secret", "1.2.3.4", NOW);
    expect(await isIdeaPassValid("secret", "1.2.3.4", pass, NOW + 1000)).toBe(true);
  });

  it("is refused for another visitor, after it expires, or when altered", async () => {
    const pass = await createIdeaPass("secret", "1.2.3.4", NOW);
    expect(await isIdeaPassValid("secret", "5.6.7.8", pass, NOW)).toBe(false);
    expect(await isIdeaPassValid("secret", "1.2.3.4", pass, NOW + IDEA_PASS_SECONDS * 1000)).toBe(false);
    const later = `${NOW + 999_999_999}.${pass.split(".")[1]}`;
    expect(await isIdeaPassValid("secret", "1.2.3.4", later, NOW)).toBe(false);
    expect(await isIdeaPassValid("other", "1.2.3.4", pass, NOW)).toBe(false);
    expect(await isIdeaPassValid("secret", "1.2.3.4", undefined, NOW)).toBe(false);
  });
});

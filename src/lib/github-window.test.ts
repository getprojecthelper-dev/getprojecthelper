import { expect, it, vi } from "vitest";

import { returnToProject, waitForGithub } from "./github-window";

it("hands the sign-in to the page that started it, once", async () => {
  const onReturn = vi.fn();
  waitForGithub("mine", onReturn);
  expect(await returnToProject({ state: "mine", code: "c" })).toBe(true);
  expect(onReturn).toHaveBeenCalledExactlyOnceWith({ state: "mine", code: "c" });
  expect(await returnToProject({ state: "mine", code: "c" }, 50)).toBe(false);
});

it("ignores another project's sign-in and one that was cancelled", async () => {
  const onReturn = vi.fn();
  const stop = waitForGithub("mine", onReturn);
  expect(await returnToProject({ state: "other", code: "c" }, 50)).toBe(false);
  stop();
  expect(await returnToProject({ state: "mine", code: "c" }, 50)).toBe(false);
  expect(onReturn).not.toHaveBeenCalled();
});

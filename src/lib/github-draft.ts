import { publishChoicesSchema, type PublishChoices } from "@/lib/github-publish";

/** Keeps the student's choices in this tab while they sign in on GitHub. */
export interface GithubDraft {
  projectId: string;
  isPrivate: boolean;
  choices: PublishChoices;
}

const KEY = "github-publish";

export function saveDraft(draft: GithubDraft) {
  sessionStorage.setItem(KEY, JSON.stringify(draft));
}

export function readDraft(): GithubDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const draft = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as GithubDraft | null;
    const choices = publishChoicesSchema.safeParse(draft?.choices);
    return draft && choices.success ? { ...draft, choices: choices.data } : null;
  } catch {
    return null;
  }
}

export function clearDraft() {
  sessionStorage.removeItem(KEY);
}

import type { PremadeListing } from "./premade-listings.functions";

/** The kinds of project the store sells, in the order the filters show them. */
export const STORE_CATEGORIES = [
  { value: "software", label: "Software Development" },
  { value: "data_science", label: "Data Science" },
  { value: "project_management", label: "Project Management" },
] as const satisfies readonly { value: PremadeListing["domain"]; label: string }[];

export type StoreCategory = (typeof STORE_CATEGORIES)[number]["value"];

export const categoryLabel = (value: string) =>
  STORE_CATEGORIES.find((category) => category.value === value)?.label ?? value;

type Searchable = Pick<PremadeListing, "title" | "description" | "techStack" | "domain">;

/** Keeps projects containing every word typed, in any order, in any of their visible text. */
export function searchListings<T extends Searchable>(listings: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return listings;
  return listings.filter((entry) => {
    const text =
      `${entry.title} ${entry.description} ${entry.techStack} ${categoryLabel(entry.domain)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

const FEATURED_MAX = 5;

/** The carousel: projects the admin put on the homepage, or the newest ones when there are none. */
export function featuredListings<T extends Pick<PremadeListing, "showOnHomepage" | "isAvailable">>(
  listings: T[],
): T[] {
  const onSale = listings.filter((entry) => entry.isAvailable);
  const chosen = onSale.filter((entry) => entry.showOnHomepage);
  return (chosen.length ? chosen : onSale).slice(0, FEATURED_MAX);
}

export const techList = (techStack: string) =>
  techStack
    .split(/[,;|]/)
    .map((name) => name.trim())
    .filter(Boolean);

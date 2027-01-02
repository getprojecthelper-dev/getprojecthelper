import { describe, expect, it } from "vitest";

import { featuredListings, searchListings, techList } from "./premade-filter";

const listing = (title: string, over = {}) => ({
  title,
  description: "A guided project",
  techStack: "React, Node.js",
  domain: "software" as const,
  showOnHomepage: false,
  isAvailable: true,
  ...over,
});

describe("store search", () => {
  const all = [
    listing("Library Manager"),
    listing("Sales Forecast", { techStack: "Python, Pandas", domain: "data_science" }),
  ];
  const titles = (query: string) => searchListings(all, query).map((entry) => entry.title);

  it("finds words in any order across title, tools and category", () => {
    expect(titles("python SALES")).toEqual(["Sales Forecast"]);
    expect(titles("node.js")).toEqual(["Library Manager"]);
    expect(titles("data science")).toEqual(["Sales Forecast"]);
  });

  it("shows everything for an empty search and nothing when a word is missing", () => {
    expect(titles("  ")).toHaveLength(2);
    expect(titles("python library")).toEqual([]);
  });
});

describe("featured projects", () => {
  it("uses the admin's homepage picks, or the newest when there are none", () => {
    const picks = [listing("A"), listing("B", { showOnHomepage: true })];
    expect(featuredListings(picks).map((entry) => entry.title)).toEqual(["B"]);
    expect(featuredListings([listing("A"), listing("C")])).toHaveLength(2);
  });

  it("never features a project that can't be bought, and stops at five", () => {
    expect(featuredListings([listing("A", { showOnHomepage: true, isAvailable: false })])).toEqual(
      [],
    );
    expect(featuredListings(Array.from({ length: 8 }, () => listing("A")))).toHaveLength(5);
  });
});

it("splits a tech stack into names", () => {
  expect(techList("React, Node.js , ,PostgreSQL")).toEqual(["React", "Node.js", "PostgreSQL"]);
});

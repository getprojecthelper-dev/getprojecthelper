import { describe, expect, it } from "vitest";

import type { ProjectDetails } from "./readme-details";
import { buildReadme } from "./repo-files";

const step = (title: string, status: string, extra = {}) => ({
  title,
  objective: `Do ${title}`,
  kind: "step",
  status,
  blocks: [],
  insights: [],
  business_connection: null,
  ...extra,
});
const details: ProjectDetails = {
  techStack: ["Python"],
  dataset: { name: "Sales [2024]", url: "https://example.com/data", source: "Kaggle" },
  steps: [
    step("Problem Statement", "confirmed", {
      kind: "overview",
      business_connection: "Fewer empty shelves.",
      insights: ["Sales are not demand."],
      blocks: [
        { title: "Problem statement", explanation: ["Shelves run empty."] },
        { title: "Solution / approach", explanation: ["Forecast weekly sales."] },
        { title: "Technology stack", explanation: ["pandas — Reads the data."] },
        { title: "Objectives", explanation: ["Forecast 8 weeks."] },
      ],
    }),
    step("Clean", "confirmed", { insights: ["Sales are not demand.", "Dates are missing."] }),
    step("Model", "pending", { insights: ["Not checked yet."] }),
  ],
  requirements: [{ code: "R1", title: "Show a chart", status: "in_progress" }],
  experiments: [{ name: "Baseline", model: "Naive", metrics: "MAE 4", results: null }],
  tests: [{ title: "Loads the file", status: "passed" }],
  sources: [
    { title: "A paper", authors: "Rao", year: 2020, url: "https://example.com/p" },
    { title: "A bad link", authors: null, year: null, url: "javascript:alert(1)" },
  ],
};
const project = { name: "Demo", description: "About it.", details };
const files = [{ path: "main.py", content: "print(1)" }];

describe("project details in the README", () => {
  it("tells the whole story, with setup between the goals and the results", () => {
    expect(buildReadme("", files, project).match(/^## .+$/gm)).toEqual([
      "## Problem",
      "## Solution",
      "## Why it matters",
      "## Objectives",
      "## Built with",
      "## Dataset",
      "## How to run",
      "## Project structure",
      "## Progress",
      "## Requirements",
      "## Experiments",
      "## Tests",
      "## Findings and notes",
      "## References",
    ]);
  });

  it("never shows planned work as done", () => {
    const readme = buildReadme("", files, project);
    expect(readme).toContain("- [x] **Clean**: Do Clean");
    expect(readme).toContain("- [ ] **Model**: Do Model");
    expect(readme).not.toContain("Not checked yet.");
    expect(readme.match(/Sales are not demand\./g)).toHaveLength(1);
  });

  it("writes links safely", () => {
    const readme = buildReadme("", files, project);
    expect(readme).toContain("[Sales \\[2024\\]](https://example.com/data)");
    expect(readme).toContain("1. [A paper](https://example.com/p). Rao, 2020");
    expect(readme).toContain("2. A bad link");
    expect(readme).not.toContain("javascript:");
  });

  it("fits around the student's own README without repeating it", () => {
    const own = "# Mine\n\nMy intro.\n\n## Goals\n\nMy goals.\n\n## Setup\n\nMy setup.";
    const readme = buildReadme(own, files, project);
    expect(readme.startsWith("# Mine\n\nMy intro.\n\n## Problem")).toBe(true);
    expect(readme).toContain("## Goals\n\nMy goals.\n\n## Setup\n\nMy setup.");
    expect(readme).not.toContain("## Objectives");
  });

  it("leaves out sections the project has nothing for", () => {
    const empty: ProjectDetails = {
      techStack: [],
      dataset: null,
      steps: [],
      requirements: [],
      experiments: [],
      tests: [],
      sources: [],
    };
    const readme = buildReadme("", files, { ...project, details: empty });
    expect(readme.match(/^## .+$/gm)).toEqual(["## How to run", "## Project structure"]);
  });
});

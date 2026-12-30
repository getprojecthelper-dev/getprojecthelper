import { describe, expect, it } from "vitest";

import { buildReadme, fileTree, isUnbuilt, repoEntries } from "./repo-files";

const project = { name: "Stock Forecast", description: "Predicts\n demand." };
const file = (path: string, content = "x") => ({ path, type: "file", content });
const folder = (path: string) => ({ path, type: "directory", content: "" });

describe("repository files", () => {
  it("adds a README, a .gitignore and folders Git would drop", () => {
    const entries = repoEntries([
      folder("data"),
      folder("data/raw"),
      folder("src"),
      file("src/a.py"),
    ]);
    expect(entries.filter((e) => e.added).map((e) => e.path)).toEqual([
      ".gitignore",
      "data/raw/.gitkeep",
      "README.md",
    ]);
  });

  it("keeps the student's files and uses one spelling of README.md", () => {
    const entries = repoEntries([file("readme.md", "# Mine"), file(".gitignore", "*.csv")]);
    expect(entries).toEqual([file(".gitignore", "*.csv"), file("README.md", "# Mine")]);
  });

  it("treats a notebook without cells as not built", () => {
    expect(isUnbuilt(file("a.ipynb", '{"cells":[]}'))).toBe(true);
    expect(isUnbuilt(file("a.ipynb", '{"cells":[{}]}'))).toBe(false);
    expect(isUnbuilt(file("pkg/__init__.py", ""))).toBe(false);
  });

  it("draws folders first and shows a kept folder without its marker", () => {
    expect(fileTree(["app.py", "data/raw/.gitkeep", "src/a.py", "src/b.py"])).toBe(
      ["├── data/", "│   └── raw/", "├── src/", "│   ├── a.py", "│   └── b.py", "└── app.py"].join(
        "\n",
      ),
    );
  });
});

describe("README", () => {
  it("writes a complete one when the project has none", () => {
    const files = [
      file("requirements.txt", "streamlit"),
      file("notebooks/01_clean.ipynb", '{"cells":[{}]}'),
      file("dashboard/app.py", "import streamlit as st"),
    ];
    const readme = buildReadme("", files, project);
    expect(readme.match(/^#+ .+$/gm)).toEqual([
      "# Stock Forecast",
      "## Setup",
      "## How to run",
      "## Project structure",
    ]);
    expect(readme).toContain("Predicts demand.");
    expect(readme).toContain("pip install -r requirements.txt");
    expect(readme).toContain("1. `notebooks/01_clean.ipynb`");
    expect(readme).toContain("streamlit run dashboard/app.py");
  });

  it("keeps the student's text and adds only what is missing", () => {
    const own = "# My title\n\n## Installation\n\n```bash\n# run this\npip install x\n```";
    const readme = buildReadme(own, [file("requirements.txt"), file("main.py")], project);
    expect(readme.startsWith(own)).toBe(true);
    expect(readme).not.toContain("## Setup");
    expect(readme).toContain("python main.py");
    expect(readme).toContain("## Project structure");
  });

  it("leaves a complete README alone", () => {
    const own = "# A\n\n## Setup\n\n## Usage\n\n## Project structure\n\nOne file.";
    expect(buildReadme(own, [file("requirements.txt"), file("main.py")], project)).toBe(`${own}\n`);
  });

  it("suggests no command it cannot be sure of", () => {
    const readme = buildReadme("", [file("app.py", ""), file("package.json", "{oops")], project);
    expect(readme).not.toContain("How to run");
  });

  it("finds commands for web projects", () => {
    const readme = buildReadme(
      "",
      [
        file("api/main.py", "app = FastAPI()"),
        file("web/package.json", '{"scripts":{"dev":"vite"}}'),
      ],
      project,
    );
    expect(readme).toContain("uvicorn api.main:app --reload");
    expect(readme).toContain("npm --prefix web install");
    expect(readme).toContain("npm --prefix web run dev");
  });
});

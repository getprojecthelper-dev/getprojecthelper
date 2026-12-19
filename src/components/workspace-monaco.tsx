import Editor, { loader } from "@monaco-editor/react";
import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import JsonWorker from "monaco-editor/language/json/json.worker.js?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker.js?worker";
import CssWorker from "monaco-editor/language/css/css.worker.js?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker.js?worker";
import "@/components/workspace-notebook.css";
import { fileLanguage, notebookToPython, pythonToNotebook } from "@/lib/project-workspace";

// Bundled locally: editor loading never depends on a third-party CDN.
globalThis.MonacoEnvironment = {
  getWorker: (_id, label) => {
    if (label === "json") return new JsonWorker();
    if (label === "typescript" || label === "javascript") return new TsWorker();
    if (["css", "scss", "less"].includes(label)) return new CssWorker();
    if (["html", "handlebars", "razor"].includes(label)) return new HtmlWorker();
    return new EditorWorker();
  },
};
loader.config({ monaco });

export default function WorkspaceMonaco({
  path,
  content,
  onChange,
  readOnly,
  displayText,
}: {
  path: string;
  content: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  /** Text shown read-only instead of the file, used while the build animation types it. */
  displayText?: string | undefined;
}) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  // Keep the line being typed in view.
  useEffect(() => {
    const ed = editorRef.current;
    if (displayText === undefined || !ed) return;
    const line = ed.getModel()?.getLineCount() ?? 1;
    ed.revealLine(line);
    ed.setPosition({ lineNumber: line, column: ed.getModel()?.getLineMaxColumn(line) ?? 1 });
  }, [displayText]);
  // Notebooks are stored as JSON but shown and edited as plain Python cells.
  const notebook = path.endsWith(".ipynb");
  // Keep the typed text for notebooks: converting JSON back to Python is lossy (e.g. trailing new lines).
  const typed = useRef<{ path: string; json: string; text: string } | null>(null);
  const own = typed.current && typed.current.path === path && typed.current.json === content;
  const shown =
    displayText ?? (notebook ? (own ? typed.current!.text : notebookToPython(content)) : content);
  if (notebook) {
    return (
      <NotebookCells
        path={path}
        text={shown}
        typing={displayText !== undefined}
        readOnly={readOnly || displayText !== undefined}
        onChange={(value) => {
          const json = pythonToNotebook(value, content);
          typed.current = { path, json, text: value };
          onChange(json);
        }}
      />
    );
  }
  return (
    <Editor
      path={notebook ? `${path}.py` : path}
      language={fileLanguage(path)}
      value={shown}
      onMount={(ed) => {
        editorRef.current = ed;
      }}
      onChange={(value) => {
        if (displayText !== undefined) return;
        if (!notebook) return onChange(value ?? "");
        const json = pythonToNotebook(value ?? "", content);
        typed.current = { path, json, text: value ?? "" };
        onChange(json);
      }}
      theme="vs"
      loading={<span className="text-sm text-muted-foreground">Opening editor…</span>}
      options={{
        readOnly: readOnly || displayText !== undefined,
        automaticLayout: true,
        minimap: { enabled: false },
        fontSize: 13,
        scrollBeyondLastLine: false,
        wordWrap: "on",
        tabSize: 4,
        padding: { top: 12 },
        ariaLabel: "Project file contents",
        fixedOverflowWidgets: true,
      }}
    />
  );
}

/* ------------------------- Jupyter-style cell view for .ipynb files ------------------------- */

const LINE = 19;

/** Split "# %%" Python into cells, keeping each cell's own marker line. */
function splitCells(text: string) {
  const parts = text.split(/^(?=# %%)/m).filter((c, i) => i > 0 || c.trim());
  return parts.length ? parts : ["# %%\n"];
}

function NotebookCells({
  path,
  text,
  typing,
  readOnly,
  onChange,
}: {
  path: string;
  text: string;
  typing: boolean;
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const cells = splitCells(text);
  const listRef = useRef<HTMLDivElement | null>(null);
  // While the build types a notebook, follow the newest cell.
  useEffect(() => {
    if (typing) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [typing, text]);
  let codeCount = 0;
  return (
    <div ref={listRef} className="notebook-cells" aria-label="Notebook cells">
      {cells.map((cell, i) => {
        const markdown = /^# %% \[markdown\]/.test(cell);
        const body = cell.replace(/^# %%[^\n]*\n?/, "").replace(/\n+$/, "");
        const shownBody = markdown
          ? body
              .split("\n")
              .map((l) => l.replace(/^# ?/, ""))
              .join("\n")
          : body;
        if (!markdown) codeCount += 1;
        const lines = Math.max(1, shownBody.split("\n").length);
        const update = (value: string) => {
          const next = markdown
            ? `# %% [markdown]\n${value
                .split("\n")
                .map((l) => `# ${l}`.trimEnd())
                .join("\n")}`
            : `# %%\n${value}`;
          const all = [...cells];
          all[i] = `${next}\n\n`;
          onChange(all.join("").replace(/\n+$/, "\n"));
        };
        return (
          <section key={i} className={`notebook-cell${markdown ? " is-markdown" : ""}`}>
            <span className="notebook-cell__prompt" aria-hidden="true">
              {markdown ? "" : `In [${codeCount}]:`}
            </span>
            <div className="notebook-cell__box" style={{ height: lines * LINE + 16 }}>
              <Editor
                path={`${path}.cell${i}.${markdown ? "md" : "py"}`}
                language={markdown ? "markdown" : "python"}
                value={shownBody}
                onChange={(v) => {
                  if (!readOnly) update(v ?? "");
                }}
                theme="vs"
                options={{
                  readOnly,
                  automaticLayout: true,
                  minimap: { enabled: false },
                  fontSize: 13,
                  lineHeight: LINE,
                  lineNumbers: markdown ? "off" : "on",
                  scrollBeyondLastLine: false,
                  scrollbar: { vertical: "hidden", alwaysConsumeMouseWheel: false },
                  overviewRulerLanes: 0,
                  wordWrap: "on",
                  tabSize: 4,
                  padding: { top: 8, bottom: 8 },
                  renderLineHighlight: "none",
                  ariaLabel: markdown ? "Markdown cell" : `Code cell ${codeCount}`,
                  fixedOverflowWidgets: true,
                }}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}

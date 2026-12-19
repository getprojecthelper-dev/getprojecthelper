import Editor, { loader } from "@monaco-editor/react";
import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker.js?worker";
import JsonWorker from "monaco-editor/language/json/json.worker.js?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker.js?worker";
import CssWorker from "monaco-editor/language/css/css.worker.js?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker.js?worker";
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

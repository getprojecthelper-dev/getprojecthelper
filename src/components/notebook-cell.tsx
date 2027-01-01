import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";

import { highlightLine, type TokenKind } from "@/lib/highlight";

const TOKEN_CLASS: Record<TokenKind, string> = {
  keyword: "tok-keyword",
  string: "tok-string",
  number: "tok-number",
  comment: "tok-comment",
  function: "tok-function",
  builtin: "tok-builtin",
  variable: "tok-variable",
  property: "tok-property",
  type: "tok-type",
  operator: "tok-operator",
  punct: "tok-punct",
  plain: "",
};

/** Cells stacked in one frame, numbered as Jupyter numbers them. */
export function NotebookView({ cells, first }: { cells: string[]; first: number }) {
  return (
    <div className="notebook-view">
      {cells.map((code, index) => (
        <Cell key={index} code={code} number={first + index} />
      ))}
    </div>
  );
}

function Cell({ code, number }: { code: string; number: number }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  const lines = useMemo(
    () =>
      code
        .replace(/\n$/, "")
        .split("\n")
        .map((line) => highlightLine(line, false)),
    [code],
  );
  const label = copied ? "Copied" : `Copy cell ${number}`;

  return (
    <div className="notebook-view__cell">
      <span>In [{number}]</span>
      {/* Focusable so long lines can be scrolled with the keyboard. */}
      <pre tabIndex={0}>
        {lines.map((tokens, line) => (
          <div key={line}>
            {tokens.length
              ? tokens.map((token, part) => (
                  <span key={part} className={TOKEN_CLASS[token.kind]}>
                    {token.text}
                  </span>
                ))
              : " "}
          </div>
        ))}
      </pre>
      <button type="button" aria-label={label} title={label} onClick={() => void copy()}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </button>
    </div>
  );
}

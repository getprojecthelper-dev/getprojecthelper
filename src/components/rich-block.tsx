import type { CSSProperties } from "react";

import type { RichBlock, RichRun } from "@/lib/rich-text";

function runStyle(run: RichRun): CSSProperties {
  const decoration = [run.underline ? "underline" : "", run.strike ? "line-through" : ""]
    .filter(Boolean)
    .join(" ");
  return {
    fontWeight: run.bold ? 700 : undefined,
    fontStyle: run.italic ? "italic" : undefined,
    textDecoration: decoration || undefined,
    color: run.color,
    backgroundColor: run.highlight,
    fontSize: run.sizePt ? `${run.sizePt}pt` : undefined,
    fontFamily: run.font,
  };
}

/** Draws one formatted block from the document editor as React elements (no HTML injection). */
export function RichBlockView({ block }: { block: RichBlock }) {
  const runs = block.runs.map((run, i) =>
    run.text === "\n" ? (
      <br key={i} />
    ) : (
      <span key={i} style={runStyle(run)}>
        {run.text}
      </span>
    ),
  );
  const align = block.align ? { textAlign: block.align } : {};
  if (block.tag === "h3") {
    return (
      <h4 className="paper-subheading" style={align}>
        {runs}
      </h4>
    );
  }
  if (block.tag === "h4") {
    return <h5 style={{ fontWeight: 700, margin: "6pt 0 3pt", ...align }}>{runs}</h5>;
  }
  if (block.tag === "li") {
    return (
      <p
        style={{
          margin: "0 0 2pt",
          paddingLeft: `${0.25 + (block.depth ?? 0) * 0.2}in`,
          textIndent: "-0.15in",
          ...align,
        }}
      >
        <span>{block.ordered ? `${block.index}. ` : "• "}</span>
        {runs}
      </p>
    );
  }
  if (block.tag === "quote") {
    return (
      <p
        style={{
          margin: "0 0 4pt",
          paddingLeft: "0.15in",
          borderLeft: "2px solid #999",
          fontStyle: "italic",
          ...align,
        }}
      >
        {runs}
      </p>
    );
  }
  return (
    <p style={{ textIndent: "0.2in", margin: "0 0 4pt", ...align }}>{runs.length ? runs : " "}</p>
  );
}

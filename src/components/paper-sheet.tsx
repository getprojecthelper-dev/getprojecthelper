import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { DocAuthor, DocSection } from "@/lib/documents.functions";
import { RichBlockView } from "@/components/rich-block";
import { paperLayout, type PaperBlock } from "@/lib/paper-layout";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** CSS length ("210mm", "8.5in") to CSS pixels. */
function toPx(length: string) {
  const value = parseFloat(length);
  if (length.endsWith("mm")) return (value * 96) / 25.4;
  if (length.endsWith("in")) return value * 96;
  return value;
}

const PAD_X = 0.62 * 96;
const PAD_Y = 0.7 * 96;
const COLUMN_GAP = 0.28 * 96;
const FOOTER = 22;

function Block({ block }: { block: PaperBlock }) {
  if (block.kind === "abstract") {
    return (
      <p className="mb-2" style={{ fontWeight: 700, fontStyle: "italic" }}>
        <span>{block.label}—</span>
        {block.text}
      </p>
    );
  }
  if (block.kind === "heading") return <h3 className="paper-heading">{block.text}</h3>;
  if (block.kind === "rich") return <RichBlockView block={block.block} />;
  if (block.kind === "reference") {
    return (
      <p
        style={{
          fontSize: "8pt",
          textAlign: "left",
          margin: "0 0 3pt",
          paddingLeft: "0.25in",
          textIndent: "-0.25in",
        }}
      >
        {block.text}
      </p>
    );
  }
  if (block.kind === "subheading") return <h4 className="paper-subheading">{block.text}</h4>;
  return (
    <p style={{ textIndent: block.continued ? 0 : "0.2in", margin: "0 0 4pt" }}>{block.text}</p>
  );
}

function TitleBlock({ title, authors }: { title: string; authors: DocAuthor[] }) {
  return (
    <>
      <h2 className="mb-3 text-center leading-tight" style={{ fontSize: "20pt", fontWeight: 400 }}>
        {title}
      </h2>
      {authors.length ? (
        <div className="mb-4 flex flex-wrap justify-center gap-x-10 gap-y-3 text-center">
          {authors.map((a, i) => (
            <div key={i} style={{ fontSize: "10pt", lineHeight: 1.25 }}>
              <div>{a.name}</div>
              {a.affiliation ? <div>{a.affiliation}</div> : null}
              {a.role && a.role !== "Author" ? <div>{a.role}</div> : null}
              {a.email ? (
                <div style={{ fontFamily: "'Courier New', monospace", fontSize: "9pt" }}>
                  {a.email}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/**
 * The generated document typeset as real pages of the chosen paper size.
 * Blocks are measured off-screen, then packed column by column; when a page
 * is full the text continues on a new page.
 */
export function PaperSheet({
  title,
  authors,
  keywords,
  sections,
  references = [],
  paperWidth = "8.5in",
  paperHeight = "11in",
  twoColumn = true,
}: {
  title: string;
  authors: DocAuthor[];
  keywords?: string | undefined;
  sections: DocSection[];
  /** Formatted, checked reference entries shown under "References". */
  references?: string[];
  /** Page width, e.g. "210mm" for A4 portrait. */
  paperWidth?: string;
  /** Page height, e.g. "297mm" for A4 portrait. */
  paperHeight?: string;
  twoColumn?: boolean;
}) {
  const referenceKey = references.join("\n");
  const { blocks } = useMemo(
    () => paperLayout(sections, keywords, referenceKey ? referenceKey.split("\n") : []),
    [sections, keywords, referenceKey],
  );
  const pageW = toPx(paperWidth);
  const pageH = toPx(paperHeight);
  const contentW = pageW - PAD_X * 2;
  const columnW = twoColumn ? (contentW - COLUMN_GAP) / 2 : contentW;
  const contentH = pageH - PAD_Y * 2 - FOOTER;

  const headerRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [heights, setHeights] = useState<{ header: number; blocks: number[] } | null>(null);
  const [fontsReady, setFontsReady] = useState(0);

  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && setFontsReady((n) => n + 1));
    return () => {
      live = false;
    };
  }, []);

  useIsoLayoutEffect(() => {
    setHeights({
      header: headerRef.current?.offsetHeight ?? 0,
      blocks: blocks.map((_, i) => blockRefs.current[i]?.offsetHeight ?? 0),
    });
  }, [blocks, title, authors, columnW, fontsReady]);

  const pages = useMemo(() => {
    const columnsPerPage = twoColumn ? 2 : 1;
    const result: number[][][] = [];
    if (!heights) return [[blocks.map((_, i) => i)]];
    let page: number[][] = [[]];
    let column = 0;
    let used = 0;
    let available = contentH - heights.header;
    const nextColumn = () => {
      column += 1;
      used = 0;
      if (column >= columnsPerPage) {
        result.push(page);
        page = [[]];
        column = 0;
        available = contentH;
      } else {
        page.push([]);
      }
    };
    blocks.forEach((block, i) => {
      const h = heights.blocks[i] ?? 0;
      const keepWithNext = block.kind === "heading" || block.kind === "subheading";
      const needed = keepWithNext ? h + (heights.blocks[i + 1] ?? 0) : h;
      if (used > 0 && used + needed > available) nextColumn();
      page[column]!.push(i);
      used += h;
    });
    result.push(page);
    return result;
  }, [blocks, heights, contentH, twoColumn]);

  return (
    <div className="paper-pages">
      {/* Off-screen copy used only to measure each block at the real column width. */}
      <div
        aria-hidden="true"
        className="paper-sheet"
        style={{
          position: "absolute",
          left: -10000,
          top: 0,
          visibility: "hidden",
          width: contentW,
          pointerEvents: "none",
        }}
      >
        <div ref={headerRef} style={{ display: "flow-root" }}>
          <TitleBlock title={title} authors={authors} />
        </div>
        <div style={{ width: columnW }}>
          {blocks.map((block, i) => (
            <div
              key={i}
              ref={(el) => {
                blockRefs.current[i] = el;
              }}
              style={{ display: "flow-root" }}
            >
              <Block block={block} />
            </div>
          ))}
        </div>
      </div>

      {pages.map((columns, p) => (
        <div
          key={p}
          className="paper-sheet paper-page shadow-panel"
          style={{ width: pageW, height: pageH, padding: `${PAD_Y}px ${PAD_X}px` }}
        >
          {p === 0 ? (
            <div style={{ display: "flow-root" }}>
              <TitleBlock title={title} authors={authors} />
            </div>
          ) : null}
          <div style={{ display: "flex", gap: COLUMN_GAP, alignItems: "flex-start" }}>
            {columns.map((indexes, c) => (
              <div key={c} style={{ width: columnW, flex: "none" }}>
                {indexes.map((i) => (
                  <div key={i} style={{ display: "flow-root" }}>
                    <Block block={blocks[i]!} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <span className="paper-page__number">{p + 1}</span>
        </div>
      ))}
    </div>
  );
}

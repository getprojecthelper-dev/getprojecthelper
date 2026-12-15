import type { DocAuthor, DocSection } from "@/lib/documents.functions";
import type { PaperOrientation } from "@/lib/doc-templates";
import { isTwoColumn, paperLayout } from "@/lib/paper-layout";

/**
 * Builds a Word document that keeps the on-screen layout: centred title and
 * author block, bold-italic abstract, numbered small-caps headings, justified
 * Times New Roman body, and two columns for two-column templates. Long text
 * flows onto new pages of the chosen paper size.
 */

const xml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface RunStyle {
  bold?: boolean;
  italic?: boolean;
  smallCaps?: boolean;
  size?: number; // half-points
  mono?: boolean;
}

function run(text: string, style: RunStyle = {}) {
  const props = [
    style.mono ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : "",
    style.bold ? "<w:b/>" : "",
    style.italic ? "<w:i/>" : "",
    style.smallCaps ? "<w:smallCaps/>" : "",
    style.size ? `<w:sz w:val="${style.size}"/><w:szCs w:val="${style.size}"/>` : "",
  ].join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

interface ParaStyle {
  align?: "center" | "both" | "left";
  before?: number; // twips
  after?: number;
  indent?: number;
  keepNext?: boolean;
  extra?: string;
}

function para(runs: string, style: ParaStyle = {}) {
  const props = [
    style.keepNext ? "<w:keepNext/>" : "",
    `<w:spacing w:before="${style.before ?? 0}" w:after="${style.after ?? 80}"/>`,
    style.indent ? `<w:ind w:firstLine="${style.indent}"/>` : "",
    `<w:jc w:val="${style.align ?? "both"}"/>`,
    style.extra ?? "",
  ].join("");
  return `<w:p><w:pPr>${props}</w:pPr>${runs}</w:p>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="240" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
</w:styles>`;

export function buildDocx({
  title,
  authors,
  sections,
  keywords,
  format,
  pageTwips,
  orientation,
}: {
  title: string;
  authors: DocAuthor[];
  sections: DocSection[];
  keywords?: string | undefined;
  format: string;
  /** Portrait width and height of the paper in twips. */
  pageTwips: readonly [number, number];
  orientation: PaperOrientation;
}) {
  const twoColumn = isTwoColumn(format);
  const { blocks } = paperLayout(sections, keywords);
  const [short, long] = pageTwips;
  const pageSize =
    orientation === "landscape"
      ? `<w:pgSz w:w="${long}" w:h="${short}" w:orient="landscape"/>`
      : `<w:pgSz w:w="${short}" w:h="${long}"/>`;
  const margins =
    '<w:pgMar w:top="1008" w:right="893" w:bottom="1008" w:left="893" w:header="720" w:footer="720" w:gutter="0"/>';

  const header: string[] = [para(run(title, { size: 48 }), { align: "center", after: 240 })];
  for (const a of authors) {
    const lines = [
      run(a.name, { size: 22 }),
      a.affiliation ? `<w:r><w:br/></w:r>${run(a.affiliation, { italic: true })}` : "",
      a.role && a.role !== "Author" ? `<w:r><w:br/></w:r>${run(a.role)}` : "",
      a.email ? `<w:r><w:br/></w:r>${run(a.email, { mono: true, size: 18 })}` : "",
    ].join("");
    header.push(para(lines, { align: "center", after: 160 }));
  }

  // The title block is one full-width section; the body starts a continuous section after it.
  const titleBreak = para("", {
    after: 120,
    extra: `<w:sectPr>${pageSize}${margins}<w:cols w:space="403"/><w:type w:val="continuous"/></w:sectPr>`,
  });

  const body = blocks.map((block) => {
    if (block.kind === "abstract") {
      return para(
        run(`${block.label}—`, { bold: true, italic: true }) + run(block.text, { bold: true }),
        {
          after: 120,
        },
      );
    }
    if (block.kind === "heading") {
      return para(run(block.text, { smallCaps: true }), {
        align: "center",
        before: 240,
        after: 120,
        keepNext: true,
      });
    }
    if (block.kind === "subheading") {
      return para(run(block.text, { italic: true }), {
        align: "left",
        before: 160,
        after: 80,
        keepNext: true,
      });
    }
    return para(run(block.text), { indent: block.continued ? 0 : 288 });
  });

  const finalSection = `<w:sectPr>${pageSize}${margins}<w:cols w:num="${twoColumn ? 2 : 1}" w:space="403"/><w:type w:val="continuous"/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[
    ...header,
    titleBreak,
    ...body,
    finalSection,
  ].join("")}</w:body></w:document>`;

  return {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": STYLES,
    "word/document.xml": documentXml,
  };
}

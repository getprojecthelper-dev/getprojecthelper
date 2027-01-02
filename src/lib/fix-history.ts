/**
 * The fixes made to a build step. Build shows them and Code editor applies them, both from
 * here, so they always agree. The step's original parts are never changed.
 */
import { savedCells } from "@/lib/notebook";

export interface StepPart {
  file?: string;
  action?: string;
  title?: string;
  code?: string;
}
export interface FixedPart extends StepPart {
  part_number?: number;
}
interface FixRoundLike {
  diagnosis?: string;
  error_explained?: string;
  changes?: unknown[];
  fixed_blocks?: FixedPart[];
}

/** Older steps stored a single fix; newer ones store a list of rounds. */
export function fixRounds<T extends FixRoundLike>(notes: (T & { rounds?: T[] }) | null): T[] {
  if (!notes) return [];
  if (Array.isArray(notes.rounds)) return notes.rounds;
  const single =
    notes.diagnosis || notes.error_explained || notes.changes?.length || notes.fixed_blocks?.length;
  return single ? [notes] : [];
}

const same = (a?: string, b?: string) =>
  Boolean(a?.trim()) && a?.trim().toLowerCase() === b?.trim().toLowerCase();
const fileOf = (part: StepPart) => (part.file ?? "").split(" — ")[0]?.trim().replace(/^\.\//, "");

/** Which original part a fix belongs to, or -1 when that isn't clear. */
export function fixedPartIndex(parts: StepPart[], fixed: FixedPart): number {
  const only = (test: (part: StepPart) => boolean) => {
    const found = parts.flatMap((part, index) => (test(part) ? [index] : []));
    return found.length === 1 ? found[0]! : -1;
  };
  const numbered = (fixed.part_number ?? 0) - 1;
  const part = parts[numbered];
  if (part && (!fixed.title?.trim() || same(part.title, fixed.title))) return numbered;
  // The number and the title disagree, or there is no such number: trust the title.
  const byTitle = only((item) => same(item.title, fixed.title));
  if (byTitle >= 0) return byTitle;
  if (part && (!fileOf(fixed) || !fileOf(part) || same(fileOf(part), fileOf(fixed))))
    return numbered;
  return only((item) => same(fileOf(item), fileOf(fixed)));
}

/** Every usable fix in order, with the code it replaces. */
export function stepFixes(
  parts: StepPart[],
  rounds: FixRoundLike[],
): { index: number; before: string; after: string }[] {
  const current = parts.map((part) => part.code ?? "");
  return rounds
    .flatMap((round) => round.fixed_blocks ?? [])
    .flatMap((fixed) => {
      const index = fixedPartIndex(parts, fixed);
      const after = fixed.code ?? "";
      if (index < 0 || !after.trim()) return [];
      const before = current[index]!;
      current[index] = after;
      return [{ index, before, after }];
    });
}

/** The step's parts as they stand now: same files and titles, with the fixed code. */
export function partsWithFixes<T extends StepPart>(parts: T[], rounds: FixRoundLike[]): T[] {
  const now = [...parts];
  for (const fix of stepFixes(parts, rounds))
    now[fix.index] = { ...now[fix.index]!, code: fix.after };
  return now;
}

const toLines = (text: string) => text.replace(/\r/g, "").split("\n");
const indentOf = (line: string) => line.match(/^\s*/)![0];

/** Where a piece of code sits in a file, ignoring blank lines and a shared indent. */
function locate(file: string[], code: string) {
  const wanted = toLines(code).filter((line) => line.trim());
  const found: { start: number; end: number; indent: string }[] = [];
  if (!wanted.length) return found;
  file.forEach((line, start) => {
    if (!line.trim() || !indentOf(line).endsWith(indentOf(wanted[0]!))) return;
    const indent = indentOf(line).slice(0, indentOf(line).length - indentOf(wanted[0]!).length);
    let at = start;
    for (const [i, want] of wanted.entries()) {
      while (i > 0 && at < file.length && !file[at]!.trim()) at += 1;
      if (at >= file.length || file[at]!.trimEnd() !== (indent + want).trimEnd()) return;
      at += 1;
    }
    found.push({ start, end: at, indent });
  });
  return found;
}

function replaceInText(text: string, before: string, after: string): string | null {
  const file = toLines(text);
  const places = locate(file, before);
  if (places.length !== 1) return null;
  const { start, end, indent } = places[0]!;
  const fixed = toLines(after.replace(/^(?:[ \t]*\r?\n)+|\s+$/g, "")).map((line) =>
    line.trim() ? indent + line : line,
  );
  return [...file.slice(0, start), ...fixed, ...file.slice(end)].join("\n");
}

interface Cell {
  cell_type?: string;
  source?: string | string[];
  outputs?: unknown[];
}
const cellText = ({ source }: Cell) => (Array.isArray(source) ? source.join("") : (source ?? ""));

/** Swaps one piece of code for its fix. Null when it isn't there exactly once, so nothing else is touched. */
export function replaceCode(
  path: string,
  content: string,
  before: string,
  after: string,
): string | null {
  if (!/\.ipynb$/i.test(path)) return replaceInText(content, before, after);
  const cells = savedCells(content);
  if (!cells) return null;
  const whole = savedCells(before);
  if (whole) return savedCells(after) && cells.join("\n") === whole.join("\n") ? after : null;
  const notebook = JSON.parse(content) as { cells: Cell[] };
  const matches = notebook.cells.filter(
    (cell) => cell.cell_type === "code" && locate(toLines(cellText(cell)), before).length,
  );
  const next = matches.length === 1 ? replaceInText(cellText(matches[0]!), before, after) : null;
  if (next === null) return null;
  matches[0]!.source = next.split(/(?<=\n)/);
  matches[0]!.outputs = [];
  return JSON.stringify(notebook, null, 2);
}

/** Whether a file already has this code. */
export function includesCode(path: string, content: string, code: string): boolean {
  if (!/\.ipynb$/i.test(path)) return locate(toLines(content), code).length > 0;
  const wanted = savedCells(code) ?? [code];
  const cells = savedCells(content) ?? [];
  return wanted.every((piece) => cells.some((cell) => locate(toLines(cell), piece).length));
}

/** Whether the parts hold everything in the file, so it can be rebuilt from them safely. */
export function partsCover(path: string, content: string, parts: string[]): boolean {
  const code = /\.ipynb$/i.test(path) ? savedCells(content)?.join("\n") : content;
  if (code === undefined) return false;
  const known = new Set(parts.flatMap(toLines).map((line) => line.trim()));
  return toLines(code).every((line) => !line.trim() || known.has(line.trim()));
}

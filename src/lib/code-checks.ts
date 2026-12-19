/**
 * Quick static checks run on a file while the build animation types it out.
 * They catch structural slips (unbalanced brackets, broken JSON, mixed
 * indentation, leftover placeholders); they do not execute the code.
 */

export interface CodeCheck {
  label: string;
  ok: boolean;
  detail?: string | undefined;
}

const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Bracket balance, skipping strings and comments for Python/JS-like files. */
function bracketsBalanced(text: string, hashComments: boolean) {
  const stack: string[] = [];
  let quote: string | null = null;
  let triple = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (triple ? text.startsWith(quote.repeat(3), i) : ch === quote) {
        if (triple) i += 2;
        quote = null;
        triple = false;
      } else if (!triple && ch === "\n" && quote !== "`") {
        quote = null;
      }
      continue;
    }
    if (hashComments && ch === "#") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (!hashComments && ch === "/" && text[i + 1] === "/") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (!hashComments && ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      if ((ch === '"' || ch === "'") && text.startsWith(ch.repeat(3), i)) {
        triple = true;
        i += 2;
      }
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") stack.push(ch);
    else if (PAIRS[ch]) {
      if (stack.pop() !== PAIRS[ch]) return false;
    }
  }
  return stack.length === 0;
}

export function checkCode(path: string, text: string): CodeCheck[] {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const checks: CodeCheck[] = [];
  const code = [
    "py",
    "ipynb",
    "js",
    "jsx",
    "ts",
    "tsx",
    "java",
    "c",
    "cpp",
    "cs",
    "go",
    "rs",
    "php",
    "kt",
    "swift",
  ].includes(ext);

  if (ext === "json") {
    let ok = true;
    try {
      JSON.parse(text);
    } catch {
      ok = false;
    }
    checks.push({ label: "Valid JSON", ok });
  }
  if (code) {
    checks.push({
      label: "Brackets and quotes balanced",
      ok: bracketsBalanced(text, ext === "py" || ext === "ipynb"),
    });
  }
  if (ext === "py" || ext === "ipynb") {
    const lines = text.split("\n").filter((l) => /^\s+\S/.test(l));
    const tabs = lines.some((l) => l.startsWith("\t"));
    const spaces = lines.some((l) => l.startsWith(" "));
    checks.push({ label: "Consistent indentation", ok: !(tabs && spaces) });
    const blocks = text.split("\n").every((line, i, all) => {
      if (
        !/^\s*(def|class|if|elif|else|for|while|try|except|finally|with)\b.*:\s*(#.*)?$/.test(line)
      )
        return true;
      const next = all.slice(i + 1).find((l) => l.trim() && !l.trim().startsWith("#"));
      const indent = (s: string) => s.length - s.trimStart().length;
      return next === undefined || indent(next) > indent(line);
    });
    checks.push({ label: "Every block has a body", ok: blocks });
  }
  if (ext === "txt" && /requirements/i.test(path)) {
    const bad = text
      .split("\n")
      .map((l) => l.trim())
      .filter(
        (l) =>
          l &&
          !l.startsWith("#") &&
          !/^[A-Za-z0-9_.\-[\]]+\s*([<>=!~]=?\s*[\w.*]+\s*,?\s*)*$/.test(l),
      );
    checks.push({ label: "Package list is well formed", ok: bad.length === 0, detail: bad[0] });
  }
  const placeholder = /\b(TODO|FIXME|lorem ipsum)\b|\.\.\.\s*$/m.test(text);
  checks.push({ label: "No placeholders left", ok: !placeholder });
  return checks;
}

import type { CSSProperties } from "react";

import { repoNameFrom } from "@/lib/github-publish";

/** Letters five squares tall, so they sit inside the seven days of a contribution graph. */
const LETTERS: Record<string, string> = {
  a: ".##. #..# #### #..# #..#",
  b: "###. #..# ###. #..# ###.",
  c: ".### #... #... #... .###",
  d: "###. #..# #..# #..# ###.",
  e: "#### #... ###. #... ####",
  f: "#### #... ###. #... #...",
  g: ".### #... #.## #..# .###",
  h: "#..# #..# #### #..# #..#",
  i: "### .#. .#. .#. ###",
  j: "..## ...# ...# #..# .##.",
  k: "#..# #.#. ##.. #.#. #..#",
  l: "#... #... #... #... ####",
  m: "#...# ##.## #.#.# #...# #...#",
  n: "#..# ##.# #.## #..# #..#",
  o: ".##. #..# #..# #..# .##.",
  p: "###. #..# ###. #... #...",
  q: ".##. #..# #..# #.## .###",
  r: "###. #..# ###. #.#. #..#",
  s: ".### #... .##. ...# ###.",
  t: "##### ..#.. ..#.. ..#.. ..#..",
  u: "#..# #..# #..# #..# .##.",
  v: "#...# #...# #...# .#.#. ..#..",
  w: "#...# #...# #.#.# ##.## #...#",
  x: "#..# #..# .##. #..# #..#",
  y: "#...# .#.#. ..#.. ..#.. ..#..",
  z: "#### ...# .##. #... ####",
  0: ".##. #..# #..# #..# .##.",
  1: ".#. ##. .#. .#. ###",
  2: "###. ...# .##. #... ####",
  3: "###. ...# .##. ...# ###.",
  4: "#..# #..# #### ...# ...#",
  5: "#### #... ###. ...# ###.",
  6: ".##. #... ###. #..# .##.",
  7: "#### ...# ..#. .#.. .#..",
  8: ".##. #..# .##. #..# .##.",
  9: ".##. #..# .### ...# .##.",
  " ": ". . . . .",
};
const COLUMNS = 80;
const WIDEST = 70;
const CELL = 12;
const STEP = 15;

/** The five rows of a word, one empty column between letters. */
const rowsOf = (word: string) =>
  [0, 1, 2, 3, 4].map((row) =>
    [...word].map((letter) => LETTERS[letter]?.split(" ")[row] ?? ".").join("."),
  );
const widthOf = (word: string) => rowsOf(word)[0]?.length ?? 0;

/** As many whole words of the title as fit on the graph. */
function shortTitle(title: string): string {
  const [first = "", ...rest] = repoNameFrom(title).split("-");
  let word = first;
  while (widthOf(word) > WIDEST) word = word.slice(0, -1);
  if (word !== first) return word;
  for (const next of rest) {
    if (widthOf(`${word} ${next}`) > WIDEST) break;
    word = `${word} ${next}`;
  }
  return word;
}

/** Same squares every time, so the server and the browser draw the same picture. */
const scatter = (column: number, row: number) => (column * 37 + row * 101 + column * row * 13) % 17;

/** The project's name written on a GitHub contribution graph. Decorative. */
export function ContributionWord({ title }: { title: string }) {
  const word = shortTitle(title);
  const rows = rowsOf(word);
  const cells = [];
  for (let column = 0; column < COLUMNS; column++) {
    for (let day = 0; day < 7; day++) {
      const lit = rows[day - 1]?.[column - 1] === "#";
      const noise = scatter(column, day);
      const level = lit ? (noise % 4 ? 4 : 3) : noise < 2 ? 2 : noise < 5 ? 1 : 0;
      cells.push(
        <rect
          key={`${column}-${day}`}
          x={column * STEP}
          y={day * STEP}
          width={CELL}
          height={CELL}
          rx={3}
          data-level={level}
          style={lit ? ({ "--column": column } as CSSProperties) : undefined}
        />,
      );
    }
  }
  return (
    <div className="contribution-word" aria-hidden="true">
      <svg
        // A new project draws its own name from the start.
        key={word}
        viewBox={`0 0 ${COLUMNS * STEP} ${7 * STEP - (STEP - CELL)}`}
        style={
          {
            "--word-columns": widthOf(word) + 2,
            "--first-word-columns": widthOf(word.split(" ")[0] ?? "") + 2,
          } as CSSProperties
        }
      >
        {cells}
      </svg>
    </div>
  );
}

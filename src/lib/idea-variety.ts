/** Keeps project suggestions new: a different brief each time, and no idea shown twice. */

/** Where a project can be set. A few are drawn at random for every round. */
export const SETTINGS = [
  "farming and crops",
  "food waste and restaurants",
  "public transport",
  "road safety",
  "cycling and walking",
  "water supply",
  "air quality",
  "home energy use",
  "solar and wind power",
  "recycling",
  "wildlife and forests",
  "weather and flooding",
  "hospitals and clinics",
  "mental wellbeing",
  "fitness and sport",
  "elderly care",
  "accessibility and disability",
  "schools and exams",
  "language learning",
  "libraries and archives",
  "museums and local history",
  "music and audio",
  "film and television",
  "video games",
  "news and misinformation",
  "charities and volunteering",
  "local government services",
  "housing and rent",
  "construction and buildings",
  "factories and machine repair",
  "parcel delivery",
  "airports and travel",
  "tourism and events",
  "small shops",
  "personal finance",
  "insurance claims",
  "job hunting",
  "legal documents",
  "emergency services",
  "astronomy and space",
  "fashion and textiles",
  "pets and animal shelters",
];

/** Ways to come at a topic, for when the student has already chosen it. */
export const ANGLES = [
  "help one specific group of people make a daily decision",
  "warn early, before something goes wrong",
  "compare two methods fairly and explain the trade-off",
  "combine two sources that are rarely used together",
  "make a confusing subject easy to understand",
  "find a hidden pattern or unusual case",
  "check whether a common belief is true",
  "save time on a repetitive manual task",
  "match people with the right option",
  "plan or schedule limited resources",
  "work with text, images, audio or maps instead of plain tables",
  "measure whether a change really worked",
  "check quality and catch mistakes",
  "keep working offline, on a small budget or on a simple device",
];

function draw(list: string[], count: number, random: () => number): string[] {
  const left = [...list];
  return Array.from({ length: Math.min(count, left.length) }, () =>
    left.splice(Math.floor(random() * left.length), 1),
  ).flat();
}

/** The part of the brief that changes every time. */
export function varietyBrief(hasTopic: boolean, count: number, random = Math.random): string {
  const angles = draw(ANGLES, count, random).map((angle, index) => `${index + 1}. ${angle}`);
  return hasTopic
    ? `Stay on the student's topic, but give each project a different angle from this list, in order:\n${angles.join("\n")}\nSkip an angle that does not suit the topic and use another one instead.`
    : `Set each project in a different one of these areas: ${draw(SETTINGS, count, random).join("; ")}.\nGive each a different angle:\n${angles.join("\n")}`;
}

const COMMON_WORDS = ["and", "the", "for", "with", "using", "based", "system"];
const titleWords = (title: string) =>
  new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(" ")
      .filter((word) => word.length > 2 && !COMMON_WORDS.includes(word)),
  );
const plain = (title: string) => title.trim().toLowerCase();

/** True when two project titles share most of their meaningful words. */
export function similarTitle(a: string, b: string): boolean {
  const first = titleWords(a);
  const second = titleWords(b);
  if (!first.size || !second.size) return plain(a) === plain(b);
  const common = [...first].filter((word) => second.has(word)).length;
  return common / Math.min(first.size, second.size) >= 0.6;
}

/**
 * New ideas first. A narrow topic can run out of clearly different titles, so close
 * ones may fill the gaps, but an idea that was already shown never comes back.
 */
export function pickFresh<T extends { title: string }>(ideas: T[], shown: string[], count: number) {
  const seen = new Set(shown.map(plain));
  const batch: T[] = [];
  const close: T[] = [];
  for (const idea of ideas) {
    if (!idea?.title || seen.has(plain(idea.title))) continue;
    if (batch.some((other) => similarTitle(other.title, idea.title))) continue;
    (shown.some((title) => similarTitle(title, idea.title)) ? close : batch).push(idea);
  }
  for (const idea of close) {
    if (batch.length >= count) break;
    if (!batch.some((other) => similarTitle(other.title, idea.title))) batch.push(idea);
  }
  return batch.slice(0, count);
}

/** How many earlier titles are remembered and sent for each field. */
export const HISTORY_LIMIT = 60;
const historyKey = (userId: string, domain: string) => `gph:shown-ideas:${userId}:${domain}`;

/** Titles this student has been shown before in this browser, oldest first. */
export function shownIdeas(userId: string, domain: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(historyKey(userId, domain)) ?? "[]");
    return Array.isArray(saved)
      ? saved.filter((title): title is string => typeof title === "string")
      : [];
  } catch {
    return [];
  }
}

export function rememberIdeas(userId: string, domain: string, titles: string[]) {
  const all = [...new Set([...shownIdeas(userId, domain), ...titles])].slice(-HISTORY_LIMIT);
  try {
    localStorage.setItem(historyKey(userId, domain), JSON.stringify(all));
  } catch {
    // Storage can be blocked; suggestions still vary without it.
  }
}

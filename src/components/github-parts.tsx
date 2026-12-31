import { File, FileCode, FileText, Globe, Lock, NotebookText } from "lucide-react";

export const VISIBILITY = [
  { value: false, label: "Public", icon: Globe, note: "Anyone can see it. Good for a portfolio." },
  {
    value: true,
    label: "Private",
    icon: Lock,
    note: "Only you can see it. GitHub will ask for wider access to your repositories.",
  },
];

// Names and colours as GitHub shows them.
const KINDS: { name: string; color: string; match: RegExp; icon: typeof File }[] = [
  { name: "Jupyter Notebook", color: "#da5b0b", match: /\.ipynb$/i, icon: NotebookText },
  { name: "Python", color: "#3572a5", match: /\.py$/i, icon: FileCode },
  { name: "TypeScript", color: "#3178c6", match: /\.tsx?$/i, icon: FileCode },
  { name: "JavaScript", color: "#b8a312", match: /\.(jsx?|mjs|cjs)$/i, icon: FileCode },
  { name: "HTML", color: "#e34c26", match: /\.html?$/i, icon: FileCode },
  { name: "CSS", color: "#663399", match: /\.s?css$/i, icon: FileCode },
  { name: "SQL", color: "#c77400", match: /\.sql$/i, icon: FileCode },
  { name: "Java", color: "#b07219", match: /\.java$/i, icon: FileCode },
  { name: "Markdown", color: "#083fa1", match: /\.md$/i, icon: FileText },
  { name: "Text and data", color: "#1a7f37", match: /\.(txt|csv|json|ya?ml)$/i, icon: FileText },
  { name: "Git settings", color: "#8590a0", match: /(^|\/)\.git\w+$/i, icon: File },
];
const OTHER = { name: "Other", color: "#6e7781", icon: File };
export const kindOf = (path: string) => KINDS.find(({ match }) => match.test(path)) ?? OTHER;

export function FileIcon({ path }: { path: string }) {
  const { icon: Icon, color } = kindOf(path);
  return <Icon aria-hidden="true" style={{ color }} />;
}

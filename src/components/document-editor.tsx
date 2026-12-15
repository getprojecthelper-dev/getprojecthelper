import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";

import "@/components/document-editor.css";

const FONTS = ["Times New Roman", "Georgia", "Arial", "Calibri", "Verdana", "Courier New"];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36];
const STYLES = [
  { value: "p", label: "Normal text" },
  { value: "h2", label: "Section heading" },
  { value: "h3", label: "Subheading" },
  { value: "h4", label: "Minor heading" },
];

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`doc-editor__tool${active ? " is-active" : ""}`}
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      // Keep the text selection while clicking the toolbar.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const style = e.getAttributes("textStyle") as {
        fontFamily?: string;
        fontSize?: string;
        color?: string;
      };
      return {
        block: e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : e.isActive("heading", { level: 4 })
              ? "h4"
              : "p",
        font: style.fontFamily?.replace(/["']/g, "").split(",")[0] ?? "",
        size: style.fontSize ? String(parseFloat(style.fontSize)) : "",
        color: style.color ?? "#202124",
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        highlight: e.isActive("highlight"),
        align:
          (["left", "center", "right", "justify"] as const).find((a) =>
            e.isActive({ textAlign: a }),
          ) ?? "left",
        bullet: e.isActive("bulletList"),
        ordered: e.isActive("orderedList"),
        quote: e.isActive("blockquote"),
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
      };
    },
  });
  const chain = () => editor.chain().focus();

  return (
    <div className="doc-editor__toolbar" role="toolbar" aria-label="Formatting">
      <ToolButton label="Undo" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 />
      </ToolButton>
      <ToolButton label="Redo" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 />
      </ToolButton>
      <span className="doc-editor__divider" />

      <select
        className="doc-editor__select doc-editor__select--style"
        aria-label="Text style"
        value={state.block}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "p") chain().setParagraph().run();
          else
            chain()
              .setHeading({ level: Number(v[1]) as 2 | 3 | 4 })
              .run();
        }}
      >
        {STYLES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <select
        className="doc-editor__select doc-editor__select--font"
        aria-label="Font"
        value={state.font}
        onChange={(e) =>
          e.target.value
            ? chain().setFontFamily(e.target.value).run()
            : chain().unsetFontFamily().run()
        }
      >
        <option value="">Default font</option>
        {FONTS.map((f) => (
          <option key={f} value={f} style={{ fontFamily: f }}>
            {f}
          </option>
        ))}
      </select>
      <select
        className="doc-editor__select doc-editor__select--size"
        aria-label="Font size"
        value={state.size}
        onChange={(e) =>
          e.target.value
            ? chain().setFontSize(`${e.target.value}pt`).run()
            : chain().unsetFontSize().run()
        }
      >
        <option value="">Size</option>
        {SIZES.map((s) => (
          <option key={s} value={String(s)}>
            {s}
          </option>
        ))}
      </select>
      <span className="doc-editor__divider" />

      <ToolButton label="Bold" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold />
      </ToolButton>
      <ToolButton label="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic />
      </ToolButton>
      <ToolButton
        label="Underline"
        active={state.underline}
        onClick={() => chain().toggleUnderline().run()}
      >
        <UnderlineIcon />
      </ToolButton>
      <ToolButton
        label="Strikethrough"
        active={state.strike}
        onClick={() => chain().toggleStrike().run()}
      >
        <Strikethrough />
      </ToolButton>
      <label className="doc-editor__color" title="Text colour">
        <span className="doc-editor__color-letter" style={{ borderColor: state.color }}>
          A
        </span>
        <input
          type="color"
          aria-label="Text colour"
          value={/^#[0-9a-f]{6}$/i.test(state.color) ? state.color : "#202124"}
          onChange={(e) => chain().setColor(e.target.value).run()}
        />
      </label>
      <label
        className={`doc-editor__color${state.highlight ? " is-active" : ""}`}
        title="Highlight colour"
      >
        <Highlighter />
        <input
          type="color"
          aria-label="Highlight colour"
          defaultValue="#fff59d"
          onChange={(e) => chain().setHighlight({ color: e.target.value }).run()}
        />
      </label>
      <span className="doc-editor__divider" />

      {(
        [
          ["left", "Align left", AlignLeft],
          ["center", "Centre", AlignCenter],
          ["right", "Align right", AlignRight],
          ["justify", "Justify", AlignJustify],
        ] as const
      ).map(([value, label, Icon]) => (
        <ToolButton
          key={value}
          label={label}
          active={state.align === value}
          onClick={() => chain().setTextAlign(value).run()}
        >
          <Icon />
        </ToolButton>
      ))}
      <span className="doc-editor__divider" />

      <ToolButton
        label="Bulleted list"
        active={state.bullet}
        onClick={() => chain().toggleBulletList().run()}
      >
        <List />
      </ToolButton>
      <ToolButton
        label="Numbered list"
        active={state.ordered}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <ListOrdered />
      </ToolButton>
      <ToolButton
        label="Quote"
        active={state.quote}
        onClick={() => chain().toggleBlockquote().run()}
      >
        <Quote />
      </ToolButton>
      <ToolButton
        label="Clear formatting"
        onClick={() => chain().unsetAllMarks().unsetTextAlign().setParagraph().run()}
      >
        <RemoveFormatting />
      </ToolButton>
    </div>
  );
}

/**
 * A word-processor style editor for a generated document. Each "Section
 * heading" starts a new section of the paper.
 */
export function DocumentEditor({
  title,
  onTitleChange,
  initialHtml,
  onChange,
}: {
  title: string;
  onTitleChange: (value: string) => void;
  initialHtml: string;
  onChange: (html: string) => void;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: false }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: initialHtml,
    editorProps: { attributes: { class: "doc-editor__content", "aria-label": "Document text" } },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  return (
    <div className="doc-editor">
      {editor ? (
        <Toolbar editor={editor} />
      ) : (
        <div className="doc-editor__toolbar" aria-hidden="true" />
      )}
      <div className="doc-editor__canvas">
        <div className="doc-editor__page">
          <input
            className="doc-editor__title"
            aria-label="Document title"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Document title"
          />
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}

import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

import { mentionTag } from "./markdown";

const MONOSPACE = "ui-monospace, SFMono-Regular, Menlo, monospace";

/**
 * Colors for the markdown text, from the app's CSS variables
 */
const highlightStyle = HighlightStyle.define([
  { color: "var(--primary)", fontWeight: "700", tag: tags.strong },
  { fontStyle: "italic", tag: tags.emphasis },
  { color: "var(--muted)", tag: tags.strikethrough, textDecoration: "line-through" },
  {
    background: "#00000033",
    borderRadius: "3px",
    fontFamily: MONOSPACE,
    fontSize: "0.85em",
    tag: tags.monospace,
  },
  // Markdown marks, where they show
  { color: "var(--disabled)", tag: tags.processingInstruction },
  { color: "var(--muted)", tag: tags.url },
  { color: "var(--highlight)", tag: tags.link },
  { color: "#6b7480", tag: tags.comment },
  // A tag of a person in source mode. Preview shows a chip instead.
  { color: "var(--highlight)", tag: mentionTag },
]);

const editorTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "transparent",
      color: "var(--secondary)",
      fontSize: "14px",
    },
    "&.cm-focused": { outline: "none" },
    // CodeMirror's base theme sets a monospace font here. Preview uses the
    // page's font, and source mode sets monospace below.
    ".cm-scroller": { fontFamily: "inherit" },
    ".cm-content": {
      // The same color as the text
      caretColor: "var(--secondary)",
      fontFamily: "inherit",
      lineHeight: "1.6",
      padding: "2px 0",
    },
    ".cm-line": { padding: "0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--secondary)" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
      { background: "#5eb1bf40" },
    ".cm-placeholder": { color: "var(--disabled)", fontStyle: "italic" },

    ".cm-lp-h1": { color: "var(--primary)", fontSize: "1.4em", fontWeight: "600" },
    ".cm-lp-h2": {
      borderTop: "1px solid var(--bg-highlight)",
      color: "var(--primary)",
      fontSize: "1.15em",
      fontWeight: "600",
      paddingTop: "8px",
    },
    ".cm-lp-h3": { color: "var(--primary)", fontWeight: "600" },
    ".cm-lp-quote": {
      borderLeft: "3px solid var(--disabled)",
      color: "var(--muted)",
      paddingLeft: "10px",
    },
    ".cm-lp-bullet": { color: "var(--highlight)", display: "inline-block", width: "1em" },
    ".cm-lp-check": {
      accentColor: "var(--highlight)",
      cursor: "pointer",
      margin: "0 6px 0 0",
      position: "relative",
      top: "2px",
    },
    ".cm-lp-done": { color: "var(--muted)", textDecoration: "line-through" },
    ".cm-lp-time": { color: "var(--highlight)", cursor: "pointer" },
    ".cm-lp-time:hover": { textDecoration: "underline" },
    ".cm-lp-label": {
      color: "var(--muted)",
      fontSize: "0.8em",
      letterSpacing: "0.06em",
      textTransform: "uppercase",
    },
    ".cm-lp-mention": {
      background: "var(--bg-highlight)",
      borderRadius: "4px",
      color: "var(--highlight)",
      padding: "0 3px",
    },
    // A tag of the current user
    ".cm-lp-mentionMe": { background: "var(--highlight)", color: "var(--background)" },
    // The "@" menu
    ".cm-tooltip.cm-tooltip-autocomplete": {
      background: "var(--background-light)",
      border: "1px solid var(--disabled)",
      borderRadius: "6px",
      overflow: "hidden",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul": {
      fontFamily: "inherit",
      maxHeight: "12em",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
      color: "var(--secondary)",
      padding: "4px 10px",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
      background: "var(--highlight-dark)",
      color: "var(--primary)",
    },
    ".cm-completionMatchedText": { color: "var(--highlight)", textDecoration: "none" },
    // The line of a hidden track comment takes no space
    ".cm-lp-collapsed": { fontSize: "0", lineHeight: "0" },
    ".cm-lp-trackLabel": {
      background: "var(--bg-highlight)",
      borderRadius: "6px",
      color: "var(--error)",
      fontSize: "11px",
      padding: "1px 6px",
    },

    // Source and plain modes: the text as it is, in a monospace font
    "&.cm-source .cm-content, &.cm-plain .cm-content": {
      fontFamily: MONOSPACE,
      fontSize: "12px",
      // Shows "<!--" as typed, not as an arrow
      fontVariantLigatures: "none",
      lineHeight: "1.55",
    },
  },
  { dark: true }
);

export const noteEditorTheme = editorTheme;

// Colors the markdown marks and text, for preview and source mode
export const markdownHighlighting = syntaxHighlighting(highlightStyle);

// Marks the editor for the source mode styles above
export const sourceMode = EditorView.editorAttributes.of({ class: "cm-source" });

// Marks the editor for the plain mode styles above
export const plainModeClass = EditorView.editorAttributes.of({ class: "cm-plain" });

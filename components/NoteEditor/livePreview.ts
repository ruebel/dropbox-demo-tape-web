import { syntaxTree } from "@codemirror/language";
import { EditorState, Facet, Range } from "@codemirror/state";
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from "@codemirror/view";

import { readMentionAt } from "@/utils/mentions";
import { findTimestamps } from "@/utils/timestamps";
import { getTrackIdFromLine, getTrackSections, TrackRef } from "@/utils/trackNotes";

/*
 * Live preview, like Obsidian's: markdown marks ("**", "## ", "[](url)") are
 * hidden on every line except the lines with the cursor, so the text reads
 * as formatted text but stays plain markdown. Without focus, no line has the
 * cursor, so the whole text shows formatted.
 */

/**
 * The ids of the playlist's tracks. In preview, a track comment whose id is
 * not here gets a "Not in this playlist" label. Null hides every track
 * comment.
 */
export const trackIdsFacet = Facet.define<
  ReadonlySet<string> | null,
  ReadonlySet<string> | null
>({
  combine: (values) => (values.length ? values[values.length - 1] : null),
});

export type TimestampOptions = {
  // Called for a click on a timestamp, with its time, and with `tracks`, the
  // track whose section it is in
  onClick: (ms: number, trackId: string | null) => void;
  // Only timestamps in these tracks' sections can be clicked. Null makes
  // every timestamp clickable.
  tracks: TrackRef[] | null;
};

/**
 * Makes timestamps such as "1:20" clickable in preview. Null leaves them as
 * text.
 */
export const timestampsFacet = Facet.define<
  TimestampOptions | null,
  TimestampOptions | null
>({
  combine: (values) => (values.length ? values[values.length - 1] : null),
});

/**
 * The current user's account id. In preview, their tags are highlighted.
 */
export const currentAccountFacet = Facet.define<string | null, string | null>({
  combine: (values) => (values.length ? values[values.length - 1] : null),
});

// Syntax nodes whose text is not prose, so a time in them is not a timestamp
const NOT_PROSE = new Set([
  "CodeBlock",
  "CommentBlock",
  "FencedCode",
  "HTMLBlock",
  "InlineCode",
  "Mention",
  "URL",
]);

function isInProse(state: EditorState, pos: number) {
  let node = syntaxTree(state).resolveInner(pos, 1);
  while (!NOT_PROSE.has(node.name)) {
    if (!node.parent) return true;
    node = node.parent;
  }
  return false;
}

/**
 * Marks the clickable timestamps on the lines in `from` to `to`, except on
 * `activeLines`
 */
function addTimestamps(
  state: EditorState,
  decorations: Range<Decoration>[],
  { from, to }: { from: number; to: number },
  activeLines: ReadonlySet<number>
) {
  const options = state.facet(timestampsFacet);
  if (!options) return;

  const { doc } = state;
  const sections = options.tracks && getTrackSections(doc.toString(), options.tracks);

  for (let pos = from; pos <= to; ) {
    const line = doc.lineAt(pos);
    pos = line.to + 1;
    if (activeLines.has(line.number)) continue;

    for (const timestamp of findTimestamps(line.text)) {
      const start = line.from + timestamp.from;
      if (!isInProse(state, start)) continue;

      const section = sections?.find((s) => s.from <= start && start < s.to);
      if (sections && !section) continue;

      decorations.push(
        Decoration.mark({
          attributes: {
            "data-ms": String(timestamp.ms),
            ...(section && { "data-track-id": section.trackId }),
          },
          class: "cm-lp-time",
        }).range(start, line.from + timestamp.to)
      );
    }
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }

  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-lp-bullet";
    bullet.textContent = "•";
    return bullet;
  }
}

export class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  eq(other: CheckboxWidget) {
    return other.checked === this.checked;
  }

  toDOM() {
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "cm-lp-check";
    box.checked = this.checked;
    box.tabIndex = -1;
    return box;
  }

  // Lets the editor's mousedown handler see clicks, to toggle the text
  ignoreEvent() {
    return false;
  }
}

class LabelWidget extends WidgetType {
  constructor(readonly label: string) {
    super();
  }

  eq(other: LabelWidget) {
    return other.label === this.label;
  }

  toDOM() {
    const label = document.createElement("span");
    label.className = "cm-lp-trackLabel";
    label.textContent = this.label;
    return label;
  }
}

export const NOT_IN_PLAYLIST = "Not in this playlist";

export class MentionWidget extends WidgetType {
  constructor(
    readonly name: string,
    readonly isCurrentUser: boolean
  ) {
    super();
  }

  eq(other: MentionWidget) {
    return other.name === this.name && other.isCurrentUser === this.isCurrentUser;
  }

  toDOM() {
    const chip = document.createElement("span");
    chip.className = this.isCurrentUser ? "cm-lp-mention cm-lp-mentionMe" : "cm-lp-mention";
    chip.textContent = `@${this.name}`;
    return chip;
  }
}

/**
 * Shows each tag of a person in `ranges` as a chip with their name. Unlike
 * other marks, a tag stays a chip on the cursor's line, because its account
 * id means nothing to the reader.
 */
export function buildMentionDecorations(
  state: EditorState,
  ranges: readonly { from: number; to: number }[]
): DecorationSet {
  const currentAccountId = state.facet(currentAccountFacet);
  const decorations: Range<Decoration>[] = [];

  for (const { from, to } of ranges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        if (node.name !== "Mention") return;
        const mention = readMentionAt(state.doc.sliceString(node.from, node.to), 0);
        if (!mention) return;
        decorations.push(
          Decoration.replace({
            widget: new MentionWidget(mention.name, mention.accountId === currentAccountId),
          }).range(node.from, node.to)
        );
      },
    });
  }

  return Decoration.set(decorations, true);
}

type PreviewOptions = {
  // Line numbers with the cursor, whose marks stay visible
  activeLines: ReadonlySet<number>;
  // The document ranges to decorate, usually the visible ones
  ranges: readonly { from: number; to: number }[];
};

/**
 * Whether a line is a lyrics label such as "[Chorus]" or "[Verse 1]"
 */
function isLabelLine(text: string) {
  const trimmed = text.trim();
  return (
    trimmed.length > 2 &&
    trimmed.startsWith("[") &&
    trimmed.endsWith("]") &&
    !trimmed.includes("](")
  );
}

/**
 * Builds the decorations that hide markdown marks and style the text
 */
export function buildPreviewDecorations(
  state: EditorState,
  { activeLines, ranges }: PreviewOptions
): DecorationSet {
  const { doc } = state;
  const trackIds = state.facet(trackIdsFacet);
  const decorations: Range<Decoration>[] = [];

  const hide = (from: number, to: number) => {
    if (to > from) decorations.push(Decoration.replace({}).range(from, to));
  };
  const addLineClass = (pos: number, className: string) => {
    decorations.push(
      Decoration.line({ class: className }).range(doc.lineAt(pos).from)
    );
  };
  // Includes the space after a mark like "### " or "> "
  const withSpace = (to: number) =>
    doc.sliceString(to, to + 1) === " " ? to + 1 : to;

  for (const { from, to } of ranges) {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      if (isLabelLine(line.text)) addLineClass(line.from, "cm-lp-label");
      pos = line.to + 1;
    }
    addTimestamps(state, decorations, { from, to }, activeLines);

    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const line = doc.lineAt(node.from);
        const isActive = activeLines.has(line.number);
        const parent = node.node.parent?.name;

        switch (node.name) {
          case "ATXHeading1":
            addLineClass(node.from, "cm-lp-h1");
            break;
          case "ATXHeading2":
            addLineClass(node.from, "cm-lp-h2");
            break;
          case "ATXHeading3":
          case "ATXHeading4":
          case "ATXHeading5":
          case "ATXHeading6":
            addLineClass(node.from, "cm-lp-h3");
            break;
          case "HeaderMark":
            if (!isActive && parent?.startsWith("ATXHeading")) {
              hide(node.from, withSpace(node.to));
            }
            break;
          case "EmphasisMark":
          case "StrikethroughMark":
            if (!isActive) hide(node.from, node.to);
            break;
          case "CodeMark":
            // Only inline code: the fences of a code block stay visible
            if (!isActive && parent === "InlineCode") hide(node.from, node.to);
            break;
          case "LinkMark":
          case "URL":
          case "LinkTitle":
            if (!isActive && parent === "Link") hide(node.from, node.to);
            break;
          case "Blockquote":
            for (let pos = node.from; pos <= node.to; ) {
              const quoteLine = doc.lineAt(pos);
              addLineClass(quoteLine.from, "cm-lp-quote");
              pos = quoteLine.to + 1;
            }
            break;
          case "QuoteMark":
            if (!isActive) hide(node.from, withSpace(node.to));
            break;
          case "ListMark": {
            if (isActive) break;
            const mark = doc.sliceString(node.from, node.to);
            if (node.node.nextSibling?.name === "Task") {
              // The checkbox stands in for the list mark
              hide(node.from, withSpace(node.to));
            } else if (mark === "-" || mark === "*" || mark === "+") {
              decorations.push(
                Decoration.replace({ widget: new BulletWidget() }).range(
                  node.from,
                  withSpace(node.to)
                )
              );
            }
            break;
          }
          case "TaskMarker": {
            if (isActive) break;
            const checked =
              doc.sliceString(node.from, node.to).toLowerCase() === "[x]";
            const end = withSpace(node.to);
            decorations.push(
              Decoration.replace({ widget: new CheckboxWidget(checked) }).range(
                node.from,
                end
              )
            );
            if (checked && end < line.to) {
              decorations.push(
                Decoration.mark({ class: "cm-lp-done" }).range(end, line.to)
              );
            }
            break;
          }
          case "CommentBlock": {
            // A track comment takes no space, like in Obsidian, unless its
            // track is not in the playlist
            if (isActive || doc.lineAt(node.to).number !== line.number) break;
            const id = getTrackIdFromLine(line.text);
            if (!id) break;

            if (!trackIds || trackIds.has(id)) {
              hide(line.from, line.to);
              addLineClass(line.from, "cm-lp-collapsed");
            } else {
              decorations.push(
                Decoration.replace({
                  widget: new LabelWidget(NOT_IN_PLAYLIST),
                }).range(line.from, line.to)
              );
            }
            break;
          }
        }
      },
    });
  }

  return Decoration.set(decorations, true);
}

/**
 * The line numbers that have the cursor or the selection. None without
 * focus.
 */
function getActiveLines(view: EditorView) {
  const lines = new Set<number>();
  if (!view.hasFocus) return lines;

  for (const range of view.state.selection.ranges) {
    const first = view.state.doc.lineAt(range.from).number;
    const last = view.state.doc.lineAt(range.to).number;
    for (let n = first; n <= last; n++) lines.add(n);
  }
  return lines;
}

const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state) ||
        update.startState.facet(trackIdsFacet) !== update.state.facet(trackIdsFacet) ||
        update.startState.facet(timestampsFacet) !== update.state.facet(timestampsFacet)
      ) {
        this.decorations = this.build(update.view);
      }
    }

    build(view: EditorView) {
      return buildPreviewDecorations(view.state, {
        activeLines: getActiveLines(view),
        ranges: view.visibleRanges,
      });
    }
  },
  { decorations: (plugin) => plugin.decorations }
);

/**
 * The tag chips. Each chip is atomic: the cursor moves over it in one step,
 * and one Backspace or Delete removes the whole tag.
 */
const mentionChips = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildMentionDecorations(view.state, view.visibleRanges);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state) ||
        update.startState.facet(currentAccountFacet) !==
          update.state.facet(currentAccountFacet)
      ) {
        this.decorations = buildMentionDecorations(update.state, update.view.visibleRanges);
      }
    }
  },
  {
    decorations: (plugin) => plugin.decorations,
    provide: (plugin) =>
      EditorView.atomicRanges.of(
        (view) => view.plugin(plugin)?.decorations ?? Decoration.none
      ),
  }
);

/**
 * Turns "[ ]" into "[x]" and back when the user clicks a task's checkbox
 */
const checkboxClicks = EditorView.domEventHandlers({
  mousedown(event, view) {
    const target = event.target as HTMLElement;
    if (!target.classList?.contains("cm-lp-check") || !view.state.facet(EditorView.editable)) {
      return false;
    }

    const pos = view.posAtDOM(target);
    const marker = view.state.doc.sliceString(pos, pos + 3);
    view.dispatch({
      changes: { from: pos, insert: marker === "[ ]" ? "[x]" : "[ ]", to: pos + 3 },
    });
    event.preventDefault();
    return true;
  },
});

/**
 * Calls the timestamp options' onClick for a click on a timestamp. The
 * editor does not take focus, so the note stays in preview.
 */
const timestampClicks = EditorView.domEventHandlers({
  mousedown(event, view) {
    const options = view.state.facet(timestampsFacet);
    const target = (event.target as HTMLElement).closest?.(".cm-lp-time");
    if (!options || !target || event.button !== 0) return false;

    event.preventDefault();
    options.onClick(
      Number(target.getAttribute("data-ms")),
      target.getAttribute("data-track-id")
    );
    return true;
  },
});

export const livePreview = [
  livePreviewPlugin,
  mentionChips,
  checkboxClicks,
  timestampClicks,
];

/**
 * Only the clickable timestamps, for text that is not markdown, such as
 * chords. A timestamp on the cursor's line stays text, like in preview.
 */
const timestampsPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged ||
        update.startState.facet(timestampsFacet) !== update.state.facet(timestampsFacet)
      ) {
        this.decorations = this.build(update.view);
      }
    }

    build(view: EditorView) {
      const decorations: Range<Decoration>[] = [];
      const activeLines = getActiveLines(view);
      for (const range of view.visibleRanges) {
        addTimestamps(view.state, decorations, range, activeLines);
      }
      return Decoration.set(decorations, true);
    }
  },
  { decorations: (plugin) => plugin.decorations }
);

export const timestampsOnly = [timestampsPlugin, timestampClicks];

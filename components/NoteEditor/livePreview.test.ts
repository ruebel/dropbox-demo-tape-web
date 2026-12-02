import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import {
  buildPreviewDecorations,
  CheckboxWidget,
  NOT_IN_PLAYLIST,
  trackIdsFacet,
} from "@/components/NoteEditor/livePreview";
import { markdownLanguage } from "@/components/NoteEditor/markdown";

type Options = {
  // Line numbers with the cursor
  active?: number[];
  trackIds?: string[];
};

/**
 * Lists the decorations for `text` as short strings:
 * - "hide **" for hidden text
 * - "line 2 cm-lp-h2" for a class on line 2
 * - "mark cm-lp-done: Done" for a class on text
 * - "widget CheckboxWidget [x] " for text shown as a widget
 */
function describeDecorations(text: string, { active = [], trackIds }: Options = {}) {
  const state = EditorState.create({
    doc: text,
    extensions: [
      markdownLanguage,
      trackIdsFacet.of(trackIds ? new Set(trackIds) : null),
    ],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);

  const decorations = buildPreviewDecorations(state, {
    activeLines: new Set(active),
    ranges: [{ from: 0, to: state.doc.length }],
  });

  const result: string[] = [];
  decorations.between(0, state.doc.length, (from, to, decoration) => {
    const slice = state.doc.sliceString(from, to);
    const spec = decoration.spec;
    if (spec.widget) {
      result.push(`widget ${spec.widget.constructor.name} ${slice}`);
    } else if (from === to) {
      result.push(`line ${state.doc.lineAt(from).number} ${spec.class}`);
    } else if (spec.class) {
      result.push(`mark ${spec.class}: ${slice}`);
    } else {
      result.push(`hide ${slice}`);
    }
  });
  return result;
}

describe("buildPreviewDecorations", () => {
  it("hides emphasis marks", () => {
    expect(describeDecorations("A **bold** and *soft* ~~gone~~")).toEqual([
      "hide **",
      "hide **",
      "hide *",
      "hide *",
      "hide ~~",
      "hide ~~",
    ]);
  });

  it("shows the marks on a line with the cursor", () => {
    expect(describeDecorations("**one**\n**two**", { active: [2] })).toEqual([
      "hide **",
      "hide **",
    ]);
  });

  it("hides a heading's mark and styles its line", () => {
    expect(describeDecorations("## Intro\n### Mix")).toEqual([
      "line 1 cm-lp-h2",
      "hide ## ",
      "line 2 cm-lp-h3",
      "hide ### ",
    ]);
  });

  it("hides a link's brackets and URL", () => {
    expect(describeDecorations("[mastering](https://example.com)")).toEqual([
      "hide [",
      "hide ]",
      "hide (",
      "hide https://example.com",
      "hide )",
    ]);
  });

  it("hides inline code marks but not code block fences", () => {
    expect(describeDecorations("Use `v3`\n```\ncode\n```")).toEqual([
      "hide `",
      "hide `",
    ]);
  });

  it("shows a bullet for a list mark", () => {
    expect(describeDecorations("- one")).toEqual(["widget BulletWidget - "]);
  });

  it("shows a checkbox for a task and strikes out a done task", () => {
    expect(describeDecorations("- [x] Done\n- [ ] Todo")).toEqual([
      "hide - ",
      "widget CheckboxWidget [x] ",
      "mark cm-lp-done: Done",
      "hide - ",
      "widget CheckboxWidget [ ] ",
    ]);
  });

  it("checks the checkbox of a done task", () => {
    const state = EditorState.create({ doc: "- [x] Done", extensions: [markdownLanguage] });
    ensureSyntaxTree(state, state.doc.length, 5000);
    const widgets: CheckboxWidget[] = [];
    buildPreviewDecorations(state, {
      activeLines: new Set(),
      ranges: [{ from: 0, to: state.doc.length }],
    }).between(0, state.doc.length, (_from, _to, decoration) => {
      if (decoration.spec.widget instanceof CheckboxWidget) {
        widgets.push(decoration.spec.widget);
      }
    });

    expect(widgets.map((widget) => widget.checked)).toEqual([true]);
  });

  it("hides a quote mark and styles the quote's lines", () => {
    expect(describeDecorations("> Can we double it?")).toEqual([
      "line 1 cm-lp-quote",
      "hide > ",
    ]);
  });

  it("styles a lyrics label line", () => {
    expect(describeDecorations("Chorus\n[Chorus]\nTurn it up")).toContain(
      "line 2 cm-lp-label"
    );
  });

  it("does not take a link as a label", () => {
    expect(describeDecorations("[mix](https://example.com)")).not.toContain(
      "line 1 cm-lp-label"
    );
  });

  describe("track comments", () => {
    const text = "## Intro\n<!-- track: id:intro -->\nA note";

    it("hides a track comment and collapses its line", () => {
      expect(describeDecorations(text)).toEqual([
        "line 1 cm-lp-h2",
        "hide ## ",
        "line 2 cm-lp-collapsed",
        "hide <!-- track: id:intro -->",
      ]);
    });

    it("hides the comment of a track in the playlist", () => {
      expect(describeDecorations(text, { trackIds: ["id:intro"] })).toContain(
        "hide <!-- track: id:intro -->"
      );
    });

    it("labels the comment of a track not in the playlist", () => {
      expect(describeDecorations(text, { trackIds: ["id:other"] })).toContain(
        "widget LabelWidget <!-- track: id:intro -->"
      );
      expect(NOT_IN_PLAYLIST).toBe("Not in this playlist");
    });

    it("shows a track comment on a line with the cursor", () => {
      expect(describeDecorations(text, { active: [2] })).not.toContain(
        "hide <!-- track: id:intro -->"
      );
    });

    it("leaves other comments as they are", () => {
      expect(describeDecorations("<!-- a comment -->")).toEqual([]);
    });
  });
});

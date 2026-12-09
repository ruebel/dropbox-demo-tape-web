import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import {
  buildMentionDecorations,
  buildPreviewDecorations,
  CheckboxWidget,
  currentAccountFacet,
  MentionWidget,
  NOT_IN_PLAYLIST,
  TimestampOptions,
  timestampsFacet,
  trackIdsFacet,
} from "@/components/NoteEditor/livePreview";
import { markdownLanguage } from "@/components/NoteEditor/markdown";

type Options = {
  // Line numbers with the cursor
  active?: number[];
  timestamps?: TimestampOptions;
  trackIds?: string[];
};

/**
 * Lists the decorations for `text` as short strings:
 * - "hide **" for hidden text
 * - "line 2 cm-lp-h2" for a class on line 2
 * - "mark cm-lp-done: Done" for a class on text
 * - "widget CheckboxWidget [x] " for text shown as a widget
 */
function describeDecorations(
  text: string,
  { active = [], timestamps, trackIds }: Options = {}
) {
  const state = EditorState.create({
    doc: text,
    extensions: [
      markdownLanguage,
      trackIdsFacet.of(trackIds ? new Set(trackIds) : null),
      timestampsFacet.of(timestamps ?? null),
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
    } else if (spec.class === "cm-lp-time") {
      const { "data-ms": ms, "data-track-id": trackId } = spec.attributes;
      result.push(`time ${slice} ${ms}${trackId ? ` ${trackId}` : ""}`);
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

  describe("timestamps", () => {
    const anyTrack: TimestampOptions = { onClick: () => {}, tracks: null };
    const times = (text: string, options: Options = {}) =>
      describeDecorations(text, { timestamps: anyTrack, ...options }).filter((d) =>
        d.startsWith("time ")
      );

    it("marks each timestamp with its time", () => {
      expect(times("From 0:30 to **1:02:03**")).toEqual([
        "time 0:30 30000",
        "time 1:02:03 3723000",
      ]);
    });

    it("leaves timestamps as text without timestamp options", () => {
      expect(describeDecorations("At 1:20")).toEqual([]);
    });

    it("leaves timestamps on a line with the cursor as text", () => {
      expect(times("At 1:20\nAt 2:30", { active: [1] })).toEqual(["time 2:30 150000"]);
    });

    it("leaves times in code, links and comments as text", () => {
      const text = [
        "`1:20`",
        "```",
        "2:30",
        "```",
        "[3:40](https://example.com/4:50)",
        "<!-- 5:00 -->",
      ].join("\n");

      expect(times(text)).toEqual(["time 3:40 220000"]);
    });

    describe("with tracks", () => {
      const text = [
        "# Demos",
        "Before any track at 0:10",
        "## Intro",
        "<!-- track: id:intro -->",
        "The click at 0:04",
        "## Old Take",
        "<!-- track: id:gone -->",
        "Gone at 0:20",
        "## Bridge",
        "Matched by name at 1:30",
      ].join("\n");
      const tracks = [
        { id: "id:intro", name: "Intro.mp3" },
        { id: "id:bridge", name: "Bridge.mp3" },
      ];

      it("marks only timestamps in the tracks' sections, with their track", () => {
        expect(times(text, { timestamps: { onClick: () => {}, tracks } })).toEqual([
          "time 0:04 4000 id:intro",
          "time 1:30 90000 id:bridge",
        ]);
      });
    });
  });
});

describe("buildMentionDecorations", () => {
  const SAM = "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc";
  const ALEX = "dbid:AAB_x-2";

  /**
   * Lists each chip as "Name" or "Name (me)", with the text it replaces
   */
  function describeChips(text: string, currentAccountId: string | null = null) {
    const state = EditorState.create({
      doc: text,
      extensions: [markdownLanguage, currentAccountFacet.of(currentAccountId)],
    });
    ensureSyntaxTree(state, state.doc.length, 5000);

    const chips: string[] = [];
    buildMentionDecorations(state, [{ from: 0, to: state.doc.length }]).between(
      0,
      state.doc.length,
      (from, to, decoration) => {
        const widget = decoration.spec.widget as MentionWidget;
        const me = widget.isCurrentUser ? " (me)" : "";
        chips.push(`${widget.name}${me}: ${state.doc.sliceString(from, to)}`);
      }
    );
    return chips;
  }

  it("shows each tag as a chip with the person's name", () => {
    const text = `Ask @[Sam Lee](${SAM}) and **@[Alex](${ALEX})**`;

    expect(describeChips(text)).toEqual([
      `Sam Lee: @[Sam Lee](${SAM})`,
      `Alex: @[Alex](${ALEX})`,
    ]);
  });

  it("marks the current user's tags", () => {
    const text = `@[Sam Lee](${SAM}) @[Alex](${ALEX})`;

    expect(describeChips(text, ALEX)).toEqual([
      `Sam Lee: @[Sam Lee](${SAM})`,
      `Alex (me): @[Alex](${ALEX})`,
    ]);
  });

  it("skips links, tags in code, and tokens without an account id", () => {
    const text = `[Sam](https://x.com) \`@[Sam](${SAM})\` @[Sam](https://x.com)`;

    expect(describeChips(text)).toEqual([]);
  });
});

describe("tags in buildPreviewDecorations", () => {
  const SAM = "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc";

  it("does not read a tag as a link", () => {
    expect(describeDecorations(`Ask @[Sam Lee](${SAM})`)).toEqual([]);
  });

  it("does not mark a time in a tag's name as a timestamp", () => {
    const timestamps = { onClick: () => {}, tracks: null };

    expect(describeDecorations(`@[Sam 1:20](${SAM}) at 0:30`, { timestamps })).toEqual([
      "time 0:30 30000",
    ]);
  });
});

import { describe, expect, it } from "vitest";

import { mergeNotes } from "@/utils/notesMerge";
import { readTrackNotes, TrackRef, writeTrackNotes } from "@/utils/trackNotes";

const intro: TrackRef = { id: "id:intro", name: "Intro.mp3" };
const second: TrackRef = { id: "id:second", name: "Second Song.mp3" };
const tracks = [intro, second];

const BASE = `# Demos

## Intro
<!-- track: id:intro -->

Intro note

## Second Song
<!-- track: id:second -->

Second note
`;

// Changes one track's text the way the app does
const edit = (
  text: string,
  track: TrackRef,
  update: Parameters<typeof writeTrackNotes>[3]
) => writeTrackNotes(text, tracks, track.id, update);

const notesOf = (text: string) => Object.fromEntries(readTrackNotes(text, tracks));

describe("mergeNotes", () => {
  it("keeps their text when the user changed nothing", () => {
    const theirs = edit(BASE, intro, { note: "Theirs" });

    expect(mergeNotes(BASE, BASE, theirs, tracks)).toEqual({
      conflict: null,
      text: theirs,
    });
  });

  it("applies the user's change to a note that only they changed", () => {
    const mine = edit(BASE, intro, { note: "Mine" });
    const theirs = edit(BASE, second, { note: "Theirs" });

    const result = mergeNotes(BASE, mine, theirs, tracks);

    expect(result.conflict).toBeNull();
    expect(notesOf(result.text)).toEqual({
      "id:intro": { lyrics: "", note: "Mine" },
      "id:second": { lyrics: "", note: "Theirs" },
    });
  });

  it("merges the note and the lyrics of the same track separately", () => {
    const mine = edit(BASE, intro, { lyrics: "My lyrics" });
    const theirs = edit(BASE, intro, { note: "Their note" });

    const result = mergeNotes(BASE, mine, theirs, tracks);

    expect(result.conflict).toBeNull();
    expect(notesOf(result.text)["id:intro"]).toEqual({
      lyrics: "My lyrics",
      note: "Their note",
    });
  });

  it("keeps their note and returns the user's when both changed it", () => {
    const mine = edit(BASE, intro, { note: "Mine" });
    const theirs = edit(BASE, intro, { note: "Theirs" });

    const result = mergeNotes(BASE, mine, theirs, tracks);

    expect(notesOf(result.text)["id:intro"].note).toBe("Theirs");
    expect(result.conflict).toEqual({
      items: [{ field: "note", text: "Mine", trackId: "id:intro" }],
      kind: "tracks",
    });
  });

  it("merges the changes that can be merged when others conflict", () => {
    const mine = edit(edit(BASE, intro, { note: "Mine" }), second, { note: "Mine too" });
    const theirs = edit(BASE, intro, { note: "Theirs" });

    const result = mergeNotes(BASE, mine, theirs, tracks);

    expect(notesOf(result.text)["id:second"].note).toBe("Mine too");
    expect(result.conflict?.kind).toBe("tracks");
  });

  it("is not a conflict when both made the same change", () => {
    const mine = edit(BASE, intro, { note: "Same" });

    expect(mergeNotes(BASE, mine, mine, tracks)).toEqual({ conflict: null, text: mine });
  });

  it("keeps their deletion of a section and returns the user's edit to it", () => {
    const mine = edit(BASE, intro, { note: "Mine" });
    const theirs = edit(BASE, intro, { note: "" });

    const result = mergeNotes(BASE, mine, theirs, tracks);

    expect(result.text).not.toContain("## Intro");
    expect(result.conflict).toEqual({
      items: [{ field: "note", text: "Mine", trackId: "id:intro" }],
      kind: "tracks",
    });
  });

  it("adds a section the user added", () => {
    const base = "# Demos\n";
    const mine = edit(base, intro, { note: "New" });
    const theirs = "# Demos\n\nTheir intro text\n";

    const result = mergeNotes(base, mine, theirs, tracks);

    expect(result.conflict).toBeNull();
    expect(result.text).toBe(
      "# Demos\n\nTheir intro text\n\n## Intro\n<!-- track: id:intro -->\n\nNew\n"
    );
  });

  it("keeps their whole text when the user changed something outside the notes", () => {
    const mine = BASE.replace("# Demos", "# Demos (final)");
    const theirs = edit(BASE, intro, { note: "Theirs" });

    expect(mergeNotes(BASE, mine, theirs, tracks)).toEqual({
      conflict: { kind: "file", text: mine },
      text: theirs,
    });
  });
});

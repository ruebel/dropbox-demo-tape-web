import { describe, expect, it } from "vitest";

import {
  applyNoteEdits,
  applySeenMarks,
  getEntryKey,
  getEntryText,
  getSeenMark,
  hasUnreadNotes,
  isUnread,
  moveTrackNotes,
  withSeenBaseline,
} from "@/utils/playlistNotes";
import { NoteEntry, PlaylistData } from "@/utils/types";

const ME = "dbid:me";
const BAND = "dbid:band";
const INTRO = "id:intro";
const OUTRO = "id:outro";

function entry(text: string, updatedAt: string, updatedBy = BAND): NoteEntry {
  return { text, updatedAt, updatedBy };
}

function makeData(extra: Partial<PlaylistData> = {}): PlaylistData {
  return {
    artist: "Artist",
    title: "Basement Demos",
    trackNotes: {
      [INTRO]: {
        lyrics: entry("[Verse 1]", "2026-12-01T10:00:00.000Z"),
        note: entry("Needs more bass.", "2026-12-02T10:00:00.000Z"),
      },
    },
    tracks: [],
    ...extra,
  };
}

const author = { accountId: ME, now: "2026-12-07T12:00:00.000Z" };

describe("getEntryKey", () => {
  it("joins the track id and the field", () => {
    expect(getEntryKey(INTRO, "chords")).toBe("id:intro:chords");
  });
});

describe("getEntryText", () => {
  it("reads an entry's text, or empty text without one", () => {
    const data = makeData();

    expect(getEntryText(data, INTRO, "note")).toBe("Needs more bass.");
    expect(getEntryText(data, INTRO, "chords")).toBe("");
    expect(getEntryText(data, OUTRO, "note")).toBe("");
    expect(getEntryText({ ...data, trackNotes: undefined }, INTRO, "note")).toBe("");
  });
});

describe("applyNoteEdits", () => {
  it("writes an edit whose base is the latest text, with the author", () => {
    const result = applyNoteEdits(
      makeData(),
      [{ base: "Needs more bass.", field: "note", text: "Fixed.", trackId: INTRO }],
      author
    );

    expect(result.conflicts).toEqual([]);
    expect(result.data?.trackNotes?.[INTRO]).toEqual({
      lyrics: entry("[Verse 1]", "2026-12-01T10:00:00.000Z"),
      note: entry("Fixed.", author.now, ME),
    });
  });

  it("adds an entry to a track without notes, and to data without trackNotes", () => {
    const edit = { base: "", field: "chords" as const, text: "G  C  D", trackId: OUTRO };

    const result = applyNoteEdits(makeData({ trackNotes: undefined }), [edit], author);

    expect(result.data?.trackNotes).toEqual({
      [OUTRO]: { chords: entry("G  C  D", author.now, ME) },
    });
  });

  it("keeps their text and reports a conflict when someone else changed it", () => {
    const data = makeData();

    const result = applyNoteEdits(
      data,
      [{ base: "Old note.", field: "note", text: "My note.", trackId: INTRO }],
      author
    );

    expect(result.data).toBeUndefined();
    expect(result.conflicts).toEqual([{ field: "note", text: "My note.", trackId: INTRO }]);
  });

  it("writes the edits that merge and reports the ones that do not", () => {
    const result = applyNoteEdits(
      makeData(),
      [
        { base: "Old note.", field: "note", text: "My note.", trackId: INTRO },
        { base: "[Verse 1]", field: "lyrics", text: "[Verse 2]", trackId: INTRO },
      ],
      author
    );

    expect(result.conflicts).toEqual([{ field: "note", text: "My note.", trackId: INTRO }]);
    expect(getEntryText(result.data!, INTRO, "lyrics")).toBe("[Verse 2]");
    expect(getEntryText(result.data!, INTRO, "note")).toBe("Needs more bass.");
  });

  it("changes nothing when the text is already there", () => {
    const result = applyNoteEdits(
      makeData(),
      [{ base: "Old note.", field: "note", text: "Needs more bass.", trackId: INTRO }],
      author
    );

    expect(result).toEqual({ conflicts: [], data: undefined });
  });

  it("removes an entry whose text is empty or only whitespace, and a track with none left", () => {
    const result = applyNoteEdits(
      makeData(),
      [
        { base: "Needs more bass.", field: "note", text: "", trackId: INTRO },
        { base: "[Verse 1]", field: "lyrics", text: " \n ", trackId: INTRO },
      ],
      author
    );

    expect(result.data?.trackNotes).toEqual({});
  });

  it("keeps the spaces in chord lines", () => {
    const chords = "    G        C\n  D";

    const result = applyNoteEdits(
      makeData(),
      [{ base: "", field: "chords", text: chords, trackId: INTRO }],
      author
    );

    expect(getEntryText(result.data!, INTRO, "chords")).toBe(chords);
  });
});

describe("isUnread", () => {
  const seenLyrics = { [getEntryKey(INTRO, "lyrics")]: "2026-12-01T10:00:00.000Z" };

  it("is true for an entry someone else changed since the person saw it", () => {
    const data = makeData({ readBy: { [ME]: seenLyrics } });

    expect(isUnread(data, ME, INTRO, "note")).toBe(true);
    expect(isUnread(data, ME, INTRO, "lyrics")).toBe(false);
    expect(hasUnreadNotes(data, ME, INTRO)).toBe(true);
  });

  it("is false for the person's own change", () => {
    const data = makeData({ readBy: { [ME]: {} } });

    expect(isUnread(data, BAND, INTRO, "note")).toBe(false);
  });

  it("is false for a person without a record, and for a missing entry", () => {
    const data = makeData({ readBy: { [ME]: seenLyrics } });

    expect(isUnread(makeData(), ME, INTRO, "note")).toBe(false);
    expect(isUnread(data, ME, INTRO, "chords")).toBe(false);
    expect(hasUnreadNotes(data, ME, OUTRO)).toBe(false);
  });
});

describe("getSeenMark", () => {
  it("returns the entry's current version when it is unread", () => {
    const data = makeData({ readBy: { [ME]: {} } });

    expect(getSeenMark(data, ME, INTRO, "note")).toEqual({
      "id:intro:note": "2026-12-02T10:00:00.000Z",
    });
    expect(getSeenMark(data, BAND, INTRO, "note")).toBeNull();
  });
});

describe("applySeenMarks", () => {
  it("records the marks for the person and leaves other people's records", () => {
    const data = makeData({ readBy: { [BAND]: { other: "x" }, [ME]: {} } });

    const result = applySeenMarks(data, ME, {
      "id:intro:note": "2026-12-02T10:00:00.000Z",
    });

    expect(result?.readBy).toEqual({
      [BAND]: { other: "x" },
      [ME]: { "id:intro:note": "2026-12-02T10:00:00.000Z" },
    });
    expect(isUnread(result!, ME, INTRO, "note")).toBe(false);
  });

  it("drops a mark for an entry that changed since it showed", () => {
    const data = makeData({ readBy: { [ME]: {} } });

    const result = applySeenMarks(data, ME, {
      "id:intro:note": "2026-11-30T10:00:00.000Z",
    });

    expect(result).toBeUndefined();
    expect(isUnread(data, ME, INTRO, "note")).toBe(true);
  });

  it("drops the person's marks for entries that no longer exist", () => {
    const data = makeData({
      readBy: { [ME]: { "id:gone:note": "2026-11-01T10:00:00.000Z" } },
    });

    const result = applySeenMarks(data, ME, {
      "id:intro:lyrics": "2026-12-01T10:00:00.000Z",
    });

    expect(result?.readBy?.[ME]).toEqual({
      "id:intro:lyrics": "2026-12-01T10:00:00.000Z",
    });
  });

  it("returns undefined when the marks are already recorded", () => {
    const seen = { "id:intro:note": "2026-12-02T10:00:00.000Z" };
    const data = makeData({ readBy: { [ME]: seen } });

    expect(applySeenMarks(data, ME, seen)).toBeUndefined();
  });

  it("starts a person without a record with every entry seen", () => {
    const data = makeData({
      trackNotes: {
        ...makeData().trackNotes,
        [OUTRO]: { chords: entry("G", "2026-12-03T10:00:00.000Z", ME) },
      },
    });

    const result = applySeenMarks(data, ME, {});

    // Their own entries need no mark
    expect(result?.readBy?.[ME]).toEqual({
      "id:intro:lyrics": "2026-12-01T10:00:00.000Z",
      "id:intro:note": "2026-12-02T10:00:00.000Z",
    });
  });
});

describe("withSeenBaseline", () => {
  it("adds a record for a person without one", () => {
    const result = withSeenBaseline(makeData(), ME);

    expect(result?.readBy?.[ME]).toEqual({
      "id:intro:lyrics": "2026-12-01T10:00:00.000Z",
      "id:intro:note": "2026-12-02T10:00:00.000Z",
    });
    expect(hasUnreadNotes(result!, ME, INTRO)).toBe(false);
  });

  it("adds an empty record to a playlist without notes", () => {
    const result = withSeenBaseline(makeData({ trackNotes: undefined }), ME);

    expect(result?.readBy).toEqual({ [ME]: {} });
  });

  it("returns undefined for a person with a record", () => {
    expect(withSeenBaseline(makeData({ readBy: { [ME]: {} } }), ME)).toBeUndefined();
  });
});

describe("moveTrackNotes", () => {
  it("moves the track's entries and everyone's marks to the new id", () => {
    const data = makeData({
      readBy: {
        [BAND]: { "id:intro:note": "a", "id:other:note": "b" },
        [ME]: { "id:intro:lyrics": "c" },
      },
    });

    const result = moveTrackNotes(data, INTRO, OUTRO);

    expect(result?.trackNotes).toEqual({ [OUTRO]: makeData().trackNotes?.[INTRO] });
    expect(result?.readBy).toEqual({
      [BAND]: { "id:other:note": "b", "id:outro:note": "a" },
      [ME]: { "id:outro:lyrics": "c" },
    });
  });

  it("replaces the same entries of the new id and keeps its others", () => {
    const chords = entry("Am", "2026-11-01T10:00:00.000Z");
    const data = makeData({
      readBy: { [ME]: { "id:outro:chords": "x", "id:outro:note": "y" } },
      trackNotes: {
        ...makeData().trackNotes,
        [OUTRO]: { chords, note: entry("Old outro note", "2026-11-01T10:00:00.000Z") },
      },
    });

    const result = moveTrackNotes(data, INTRO, OUTRO);

    expect(result?.trackNotes?.[OUTRO]).toEqual({
      ...makeData().trackNotes?.[INTRO],
      chords,
    });
    // The mark for the replaced note no longer applies
    expect(result?.readBy?.[ME]).toEqual({ "id:outro:chords": "x" });
  });

  it("leaves readBy out when the playlist has none", () => {
    const result = moveTrackNotes(makeData(), INTRO, OUTRO);

    expect(result).not.toHaveProperty("readBy");
  });

  it("returns undefined when the track has no notes", () => {
    expect(moveTrackNotes(makeData(), OUTRO, INTRO)).toBeUndefined();
    expect(moveTrackNotes(makeData(), INTRO, INTRO)).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";

import { applyLegacyNotes, readLegacyNotes } from "@/utils/legacyNotes";
import { PlaylistData, PlaylistTrack } from "@/utils/types";

const author = { accountId: "dbid:band", now: "2026-11-20T09:00:00Z" };

function track(id: string, name: string) {
  return { id, name } as PlaylistTrack;
}

const intro = track("id:intro", "Intro.mp3");
const second = track("id:second", "Second Song.wav");
const tracks = [intro, second];

function entry(text: string) {
  return { text, updatedAt: author.now, updatedBy: author.accountId };
}

const FILE = `# Basement Demos

Recorded in the basement.

## Intro
<!-- track: id:intro -->

Needs more **bass**.

## Second Song

### Lyrics

[Verse 1]
Streetlights hum a borrowed tune

## Old Take
<!-- track: id:old -->

Keep the drum fill.

## Ideas

Try a slower tempo.
`;

describe("readLegacyNotes", () => {
  it("reads each track's note and lyrics, by track comment or heading", () => {
    const notes = readLegacyNotes(FILE, tracks, author);

    expect(notes["id:intro"]).toEqual({ note: entry("Needs more **bass**.") });
    expect(notes["id:second"]).toEqual({
      lyrics: entry("[Verse 1]\nStreetlights hum a borrowed tune"),
    });
  });

  it("keeps the notes of a track that left the playlist under its id", () => {
    const notes = readLegacyNotes(FILE, tracks, author);

    expect(notes["id:old"]).toEqual({ note: entry("Keep the drum fill.") });
  });

  it("leaves out text outside track sections", () => {
    const notes = readLegacyNotes(FILE, tracks, author);

    expect(Object.keys(notes).sort()).toEqual(["id:intro", "id:old", "id:second"]);
    expect(JSON.stringify(notes)).not.toContain("basement");
    expect(JSON.stringify(notes)).not.toContain("slower tempo");
  });

  it("leaves out a track section without text", () => {
    const notes = readLegacyNotes("## Intro\n<!-- track: id:intro -->\n\n", tracks, author);

    expect(notes).toEqual({});
  });

  it("reads an empty file as no notes", () => {
    expect(readLegacyNotes("", tracks, author)).toEqual({});
  });
});

describe("applyLegacyNotes", () => {
  function makeData(extra: Partial<PlaylistData> = {}): PlaylistData {
    return {
      artist: "Artist",
      notes: { id: "id:notes", path: "/Demos/Basement Demos.md" },
      title: "Basement Demos",
      tracks,
      ...extra,
    };
  }

  it("moves the notes into the playlist and drops the file link", () => {
    const data = applyLegacyNotes(makeData(), FILE, author);

    expect(data).not.toHaveProperty("notes");
    expect(data.trackNotes?.["id:intro"]).toEqual({ note: entry("Needs more **bass**.") });
    expect(data.title).toBe("Basement Demos");
  });

  it("keeps the entries the playlist already has", () => {
    const newer = { text: "Newer note", updatedAt: "2026-12-01T09:00:00Z", updatedBy: "dbid:me" };
    const data = applyLegacyNotes(
      makeData({ trackNotes: { "id:intro": { chords: newer, note: newer } } }),
      FILE,
      author
    );

    expect(data.trackNotes?.["id:intro"]).toEqual({ chords: newer, note: newer });
    expect(data.trackNotes?.["id:second"]?.lyrics?.text).toContain("Streetlights");
  });
});

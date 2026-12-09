import { describe, expect, it } from "vitest";

import { getTrackHeading, matchTrackSections, parseNotes, TrackRef } from "@/utils/trackNotes";

const intro: TrackRef = { id: "id:intro", name: "Intro.mp3" };
const second: TrackRef = { id: "id:second", name: "Second Song.wav" };
const bridge: TrackRef = { id: "id:bridge", name: "Bridge Idea.mp3" };
const tracks = [intro, second, bridge];

const FILE = `# Basement Demos

Recorded in the basement.

## Intro
<!-- track: id:intro -->

Needs more **bass**.
- [x] Fix the click at 0:04

## Second Song
<!-- track: id:second -->

Vocal comes in late at 1:20.

### Lyrics

[Verse 1]
Streetlights hum a borrowed tune

## Old Take
<!-- track: id:gone -->

Kept because the track is not in the playlist.
`;

describe("getTrackHeading", () => {
  it("is the file name without its extension", () => {
    expect(getTrackHeading(second)).toBe("Second Song");
  });

  it("keeps a name without an extension", () => {
    expect(getTrackHeading({ id: "id:x", name: "Untitled" })).toBe("Untitled");
  });
});

describe("parseNotes", () => {
  it("splits the file into sections at '# ' and '## ' headings", () => {
    const doc = parseNotes(FILE);

    expect(doc.preamble).toBe("");
    expect(doc.sections.map((s) => [s.level, s.heading])).toEqual([
      [1, "Basement Demos"],
      [2, "Intro"],
      [2, "Second Song"],
      [2, "Old Take"],
    ]);
  });

  it("keeps the text before the first heading as the preamble", () => {
    const doc = parseNotes("Some text\n\n## Intro\n");

    expect(doc.preamble).toBe("Some text\n\n");
  });

  it("gives back the text when the pieces are joined", () => {
    const doc = parseNotes(FILE);

    expect(doc.preamble + doc.sections.map((s) => s.raw).join("")).toBe(FILE);
  });

  it("gives back text without a line ending at the end", () => {
    const text = "## Intro\nA note";
    const doc = parseNotes(text);

    expect(doc.preamble + doc.sections.map((s) => s.raw).join("")).toBe(text);
  });

  it("reads the track id, note and lyrics of a section", () => {
    const [, , second] = parseNotes(FILE).sections;

    expect(second).toMatchObject({
      level: 2,
      lyrics: "[Verse 1]\nStreetlights hum a borrowed tune",
      note: "Vocal comes in late at 1:20.",
      trackId: "id:second",
    });
  });

  it("reads a section without a track id", () => {
    const [section] = parseNotes("## Intro\n\nHand written\n").sections;

    expect(section).toMatchObject({ note: "Hand written", trackId: null });
  });

  it("reads a section with only lyrics", () => {
    const [section] = parseNotes(
      "## Intro\n<!-- track: id:intro -->\n\n### Lyrics\n\nLa la\n"
    ).sections;

    expect(section).toMatchObject({ lyrics: "La la", note: "" });
  });

  it("finds the lyrics heading in any case", () => {
    const [section] = parseNotes("## Intro\nNote\n### lyrics\nLa la\n").sections;

    expect(section).toMatchObject({ lyrics: "La la", note: "Note" });
  });

  it("keeps spaces at the start of the first line of a note", () => {
    const [section] = parseNotes("## Intro\n\n    indented code\n").sections;

    expect(section.note).toBe("    indented code");
  });

  it("removes a closing sequence from a heading", () => {
    const [section] = parseNotes("## Intro ##\n").sections;

    expect(section.heading).toBe("Intro");
  });

  it("does not start a section at a heading inside a code block", () => {
    const text = "## Intro\n```\n# not a heading\n## nor this\n```\n";
    const doc = parseNotes(text);

    expect(doc.sections).toHaveLength(1);
    expect(doc.sections[0].note).toBe("```\n# not a heading\n## nor this\n```");
  });

  it("does not split the lyrics at a lyrics heading inside a code block", () => {
    const [section] = parseNotes("## Intro\n```\n### Lyrics\n```\n").sections;

    expect(section.lyrics).toBe("");
  });

  it("does not take a hashtag as a heading", () => {
    expect(parseNotes("#demo\n").sections).toHaveLength(0);
  });

  it("starts a level 1 section at a '# ' heading", () => {
    const doc = parseNotes("## Intro\nA note\n# Other\nMore\n");

    expect(doc.sections.map((s) => s.level)).toEqual([2, 1]);
    expect(doc.sections[0].note).toBe("A note");
  });

  it("reads a file with \\r\\n line endings", () => {
    const [section] = parseNotes("## Intro\r\nA note\r\n").sections;

    expect(section.note).toBe("A note");
  });

  it("reads an empty file", () => {
    expect(parseNotes("")).toEqual({ preamble: "", sections: [] });
  });
});

describe("matchTrackSections", () => {
  it("matches sections by track id", () => {
    const matches = matchTrackSections(parseNotes(FILE), tracks);

    expect([...matches]).toEqual([
      ["id:intro", 1],
      ["id:second", 2],
    ]);
  });

  it("matches a section without an id by name, ignoring case", () => {
    const doc = parseNotes("## bridge idea\nHand written\n");

    expect(matchTrackSections(doc, tracks).get("id:bridge")).toBe(0);
  });

  it("does not match a section with another track's id by name", () => {
    const doc = parseNotes("## Bridge Idea\n<!-- track: id:other -->\n");

    expect(matchTrackSections(doc, tracks).has("id:bridge")).toBe(false);
  });

  it("matches by id before name", () => {
    const doc = parseNotes(
      "## Intro\nBy name\n## Renamed\n<!-- track: id:intro -->\nBy id\n"
    );

    expect(matchTrackSections(doc, tracks).get("id:intro")).toBe(1);
  });

  it("gives two tracks with the same name a section each", () => {
    const a = { id: "id:a", name: "Take.mp3" };
    const b = { id: "id:b", name: "Take.mp3" };
    const doc = parseNotes("## Take\nFirst\n## Take\nSecond\n");

    expect([...matchTrackSections(doc, [a, b])]).toEqual([
      ["id:a", 0],
      ["id:b", 1],
    ]);
  });

  it("matches only the first section with the same track id", () => {
    const doc = parseNotes(
      "## Intro\n<!-- track: id:intro -->\nA\n## Intro\n<!-- track: id:intro -->\nB\n"
    );

    expect(matchTrackSections(doc, tracks).get("id:intro")).toBe(0);
  });

  it("does not match a level 1 section", () => {
    const doc = parseNotes("# Intro\nA note\n");

    expect(matchTrackSections(doc, tracks).size).toBe(0);
  });
});

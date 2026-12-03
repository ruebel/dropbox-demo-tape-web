import { describe, expect, it } from "vitest";

import {
  cleanTrackText,
  getTrackHeading,
  getTrackSections,
  matchTrackSections,
  newNotesFile,
  parseNotes,
  readTrackNotes,
  TrackRef,
  writeTrackNotes,
} from "@/utils/trackNotes";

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

describe("readTrackNotes", () => {
  it("gets the note and lyrics of each track with a section", () => {
    const notes = readTrackNotes(FILE, tracks);

    expect(Object.fromEntries(notes)).toEqual({
      "id:intro": {
        lyrics: "",
        note: "Needs more **bass**.\n- [x] Fix the click at 0:04",
      },
      "id:second": {
        lyrics: "[Verse 1]\nStreetlights hum a borrowed tune",
        note: "Vocal comes in late at 1:20.",
      },
    });
  });
});

describe("getTrackSections", () => {
  // The track id and text of each section found
  function found(text: string, tracksToFind: TrackRef[]) {
    return getTrackSections(text, tracksToFind).map(({ from, to, trackId }) => [
      trackId,
      text.slice(from, to),
    ]);
  }

  it("finds each playlist track's section, from its heading to the next", () => {
    const sections = found(FILE, tracks);

    expect(sections.map(([trackId]) => trackId)).toEqual(["id:intro", "id:second"]);
    expect(sections[0][1]).toBe(
      "## Intro\n<!-- track: id:intro -->\n\nNeeds more **bass**.\n- [x] Fix the click at 0:04\n\n"
    );
    expect(sections[1][1]).toMatch(/^## Second Song\n[\s\S]*borrowed tune\n\n$/);
  });

  it("leaves out the preamble and sections whose track is not in the playlist", () => {
    const text = found(FILE, tracks)
      .map(([, section]) => section)
      .join("");

    expect(text).not.toContain("Recorded in the basement");
    expect(text).not.toContain("Old Take");
  });

  it("finds a section matched by name", () => {
    expect(found("## Intro\n\nA note\n", [intro])).toEqual([
      ["id:intro", "## Intro\n\nA note\n"],
    ]);
  });

  it("finds nothing in a file without sections", () => {
    expect(found("Just a preamble at 1:20\n", tracks)).toEqual([]);
  });
});

describe("cleanTrackText", () => {
  it("removes blank lines at the start and the end", () => {
    expect(cleanTrackText("\n\n  \nA note\n\n", "note")).toBe("A note");
  });

  it("changes '#' and '##' headings into '###'", () => {
    expect(cleanTrackText("# Big\n## Medium\n### Small", "note")).toBe(
      "### Big\n### Medium\n### Small"
    );
  });

  it("leaves headings inside a code block as they are", () => {
    const text = "```\n# comment\n```";

    expect(cleanTrackText(text, "note")).toBe(text);
  });

  it("renames a lyrics heading in a note", () => {
    expect(cleanTrackText("A\n### Lyrics\nB", "note")).toBe(
      "A\n### Lyrics (note)\nB"
    );
  });

  it("keeps a lyrics heading in lyrics", () => {
    expect(cleanTrackText("### Lyrics", "lyrics")).toBe("### Lyrics");
  });

  it("changes \\r\\n line endings into \\n", () => {
    expect(cleanTrackText("A\r\nB", "note")).toBe("A\nB");
  });
});

describe("newNotesFile", () => {
  it("starts with the playlist title", () => {
    expect(newNotesFile("Basement Demos")).toBe("# Basement Demos\n");
  });
});

describe("writeTrackNotes", () => {
  it("changes a track's note and leaves the rest of the file as it is", () => {
    const result = writeTrackNotes(FILE, tracks, "id:intro", {
      note: "Bass is fixed.",
    });

    expect(result).toBe(
      FILE.replace(
        "Needs more **bass**.\n- [x] Fix the click at 0:04",
        "Bass is fixed."
      )
    );
  });

  it("keeps the lyrics when the note changes", () => {
    const result = writeTrackNotes(FILE, tracks, "id:second", { note: "New" });

    expect(readTrackNotes(result, tracks).get("id:second")).toEqual({
      lyrics: "[Verse 1]\nStreetlights hum a borrowed tune",
      note: "New",
    });
  });

  it("keeps the note when the lyrics change", () => {
    const result = writeTrackNotes(FILE, tracks, "id:intro", { lyrics: "La la" });

    expect(result).toContain(
      "## Intro\n<!-- track: id:intro -->\n\nNeeds more **bass**.\n- [x] Fix the click at 0:04\n\n### Lyrics\n\nLa la\n\n## Second Song"
    );
  });

  it("keeps the heading line of a section", () => {
    const text = "## Intro (v2 mix)\n<!-- track: id:intro -->\nOld\n";
    const result = writeTrackNotes(text, tracks, "id:intro", { note: "New" });

    expect(result).toBe("## Intro (v2 mix)\n<!-- track: id:intro -->\n\nNew\n");
  });

  it("adds the track id to a section matched by name", () => {
    const text = "## Intro\n\nHand written\n";
    const result = writeTrackNotes(text, tracks, "id:intro", { note: "Edited" });

    expect(result).toBe("## Intro\n<!-- track: id:intro -->\n\nEdited\n");
  });

  it("removes the section when the note and lyrics are both empty", () => {
    const result = writeTrackNotes(FILE, tracks, "id:intro", { note: "" });

    expect(result).not.toContain("## Intro");
    expect(result).toContain("Recorded in the basement.\n\n## Second Song");
  });

  it("keeps a section with lyrics when its note is emptied", () => {
    const result = writeTrackNotes(FILE, tracks, "id:second", { note: "" });

    expect(readTrackNotes(result, tracks).get("id:second")).toEqual({
      lyrics: "[Verse 1]\nStreetlights hum a borrowed tune",
      note: "",
    });
  });

  it("removes the last section and ends the file with one line ending", () => {
    const text = "# Title\n\n## Intro\n<!-- track: id:intro -->\n\nA note\n";
    const result = writeTrackNotes(text, tracks, "id:intro", { note: "" });

    expect(result).toBe("# Title\n");
  });

  it("adds a section before the first section of a later track", () => {
    const text = "## Second Song\n<!-- track: id:second -->\n\nB\n";
    const result = writeTrackNotes(text, tracks, "id:intro", { note: "A" });

    expect(result).toBe(
      "## Intro\n<!-- track: id:intro -->\n\nA\n\n## Second Song\n<!-- track: id:second -->\n\nB\n"
    );
  });

  it("adds a section at the end when no later track has one", () => {
    const result = writeTrackNotes(FILE, tracks, "id:bridge", { note: "Half time" });

    expect(result).toBe(
      `${FILE}\n## Bridge Idea\n<!-- track: id:bridge -->\n\nHalf time\n`
    );
  });

  it("adds a section with only lyrics", () => {
    const result = writeTrackNotes("", tracks, "id:intro", { lyrics: "La la" });

    expect(result).toBe(
      "## Intro\n<!-- track: id:intro -->\n\n### Lyrics\n\nLa la\n"
    );
  });

  it("adds the first section to a new file", () => {
    const result = writeTrackNotes(newNotesFile("Demos"), tracks, "id:intro", {
      note: "A",
    });

    expect(result).toBe("# Demos\n\n## Intro\n<!-- track: id:intro -->\n\nA\n");
  });

  it("adds a section to a file without a line ending at the end", () => {
    const result = writeTrackNotes("Some text", tracks, "id:intro", { note: "A" });

    expect(result).toBe("Some text\n\n## Intro\n<!-- track: id:intro -->\n\nA\n");
  });

  it("keeps sections whose track is not in the playlist", () => {
    const result = writeTrackNotes(FILE, tracks, "id:intro", { note: "New" });

    expect(result).toContain(
      "## Old Take\n<!-- track: id:gone -->\n\nKept because the track is not in the playlist.\n"
    );
  });

  it("keeps \\r\\n line endings", () => {
    const text = FILE.replaceAll("\n", "\r\n");
    const result = writeTrackNotes(text, tracks, "id:intro", { note: "New" });

    expect(result).toBe(
      FILE.replace("Needs more **bass**.\n- [x] Fix the click at 0:04", "New")
        .replaceAll("\n", "\r\n")
    );
  });

  it("returns the same text when nothing changes", () => {
    const text = "## Intro\n\nHand written\n";
    const result = writeTrackNotes(text, tracks, "id:intro", {
      note: "\nHand written\n",
    });

    expect(result).toBe(text);
  });

  it("returns the same text for a track that is not in the playlist", () => {
    expect(writeTrackNotes(FILE, tracks, "id:unknown", { note: "A" })).toBe(FILE);
  });

  it("cleans the text it writes", () => {
    const result = writeTrackNotes("", tracks, "id:intro", {
      note: "## Mix\n### Lyrics",
    });

    expect(readTrackNotes(result, tracks).get("id:intro")).toEqual({
      lyrics: "",
      note: "### Mix\n### Lyrics (note)",
    });
  });
});

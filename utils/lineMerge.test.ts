import { describe, expect, it } from "vitest";

import { getLineChanges, mergeLines } from "@/utils/lineMerge";

const lines = (...items: string[]) => items.join("\n");

describe("mergeLines", () => {
  const base = lines("Intro", "Verse", "Chorus", "Bridge", "Outro");

  it("keeps changes to different lines from both sides", () => {
    const mine = lines("Intro", "Verse, typed", "Chorus", "Bridge", "Outro");
    const theirs = lines("Intro", "Verse", "Chorus", "Bridge, theirs", "Outro");

    expect(mergeLines(base, mine, theirs)).toBe(
      lines("Intro", "Verse, typed", "Chorus", "Bridge, theirs", "Outro")
    );
  });

  it("keeps changes to lines next to each other", () => {
    const mine = lines("Intro", "Verse, typed", "Chorus", "Bridge", "Outro");
    const theirs = lines("Intro", "Verse", "Chorus, theirs", "Bridge", "Outro");

    expect(mergeLines(base, mine, theirs)).toBe(
      lines("Intro", "Verse, typed", "Chorus, theirs", "Bridge", "Outro")
    );
  });

  it("keeps mine where both changed the same line", () => {
    const mine = lines("Intro", "Verse, typed", "Chorus", "Bridge", "Outro, typed");
    const theirs = lines("Intro", "Verse, theirs", "Chorus", "Bridge", "Outro");

    expect(mergeLines(base, mine, theirs)).toBe(mine);
  });

  it("keeps a change both sides made the same way once", () => {
    const both = lines("Intro", "Verse, fixed", "Chorus", "Bridge", "Outro");

    expect(mergeLines(base, both, both)).toBe(both);
  });

  it("keeps lines both sides added at different places", () => {
    const mine = lines("New first", "Intro", "Verse", "Chorus", "Bridge", "Outro");
    const theirs = lines("Intro", "Verse", "Chorus", "Bridge", "Outro", "New last");

    expect(mergeLines(base, mine, theirs)).toBe(
      lines("New first", "Intro", "Verse", "Chorus", "Bridge", "Outro", "New last")
    );
  });

  it("keeps mine where both added lines at the same place", () => {
    const mine = lines("Intro", "Mine", "Verse", "Chorus", "Bridge", "Outro");
    const theirs = lines("Intro", "Theirs", "Verse", "Chorus", "Bridge", "Outro");

    expect(mergeLines(base, mine, theirs)).toBe(mine);
  });

  it("keeps their deleted lines deleted", () => {
    const mine = lines("Intro", "Verse, typed", "Chorus", "Bridge", "Outro");
    const theirs = lines("Intro", "Verse", "Chorus", "Outro");

    expect(mergeLines(base, mine, theirs)).toBe(
      lines("Intro", "Verse, typed", "Chorus", "Outro")
    );
  });

  it("is theirs when mine has no changes", () => {
    expect(mergeLines(base, base, "Something else")).toBe("Something else");
  });

  it("is mine when theirs has no changes", () => {
    expect(mergeLines(base, "Something else", base)).toBe("Something else");
  });
});

describe("getLineChanges", () => {
  // Applies the changes, from the last to the first so positions stay right
  function apply(from: string, to: string) {
    return getLineChanges(from, to)
      .reverse()
      .reduce(
        (text, change) => text.slice(0, change.from) + change.insert + text.slice(change.to),
        from
      );
  }

  it.each([
    ["a line changed in the middle", lines("a", "b", "c"), lines("a", "B", "c")],
    ["a line added at the start", lines("a", "b"), lines("new", "a", "b")],
    ["a line added at the end", lines("a", "b"), lines("a", "b", "new")],
    ["the last line removed", lines("a", "b"), "a"],
    ["the first line removed", lines("a", "b"), "b"],
    ["a line ending added at the end", "a", "a\n"],
    ["everything removed", lines("a", "b"), ""],
    ["text added to an empty text", "", lines("a", "b")],
    ["two separate changes", lines("a", "b", "c", "d", "e"), lines("A", "b", "c", "d", "E")],
  ])("turns one text into the other with %s", (_, from, to) => {
    expect(apply(from, to)).toBe(to);
  });

  it("makes one change per run of changed lines", () => {
    const from = lines("a", "b", "c", "d", "e");

    expect(getLineChanges(from, lines("A", "b", "c", "d", "E"))).toEqual([
      { from: 0, insert: "A\n", to: 2 },
      { from: 7, insert: "\nE", to: 9 },
    ]);
  });

  it("makes no changes for the same text", () => {
    expect(getLineChanges("a\nb", "a\nb")).toEqual([]);
  });
});

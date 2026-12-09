import { describe, expect, it } from "vitest";

import { describeNoteChanges, NoteChange } from "@/utils/noteChanges";

const NAMES: Record<string, string> = { "dbid:alex": "Alex Kim", "dbid:sam": "Sam Lee" };
const getName = (id: string) => NAMES[id];
// Local times, so the days do not depend on the time zone of the test run
const NOW = new Date(2026, 11, 9, 18, 0);
const at = (day: number, hour = 12, year = 2026) => new Date(year, 11, day, hour).toISOString();

function change(field: NoteChange["field"], updatedBy: string, updatedAt: string): NoteChange {
  return { field, updatedAt, updatedBy };
}

describe("describeNoteChanges", () => {
  it("says who changed one text and on which day", () => {
    const lines = describeNoteChanges([change("note", "dbid:sam", at(9))], getName, NOW);

    expect(lines).toEqual(["Notes updated by Sam Lee on Dec 9"]);
  });

  it("puts one person's changes on the same day on one line, in field order", () => {
    const lines = describeNoteChanges(
      [
        change("chords", "dbid:sam", at(9, 10)),
        change("note", "dbid:sam", at(9, 16)),
        change("lyrics", "dbid:sam", at(9, 12)),
      ],
      getName,
      NOW
    );

    expect(lines).toEqual(["Notes, lyrics, and chords updated by Sam Lee on Dec 9"]);
  });

  it("gives each person and each day a line, newest first", () => {
    const lines = describeNoteChanges(
      [
        change("note", "dbid:sam", at(7)),
        change("lyrics", "dbid:sam", at(9)),
        change("chords", "dbid:alex", at(8)),
        change("note", "dbid:alex", at(9, 8)),
      ],
      getName,
      NOW
    );

    expect(lines).toEqual([
      "Lyrics updated by Sam Lee on Dec 9",
      "Notes updated by Alex Kim on Dec 9",
      "Chords updated by Alex Kim on Dec 8",
      "Notes updated by Sam Lee on Dec 7",
    ]);
  });

  it("adds the year for a change in another year", () => {
    const lines = describeNoteChanges(
      [change("lyrics", "dbid:sam", at(9, 12, 2025))],
      getName,
      NOW
    );

    expect(lines).toEqual(["Lyrics updated by Sam Lee on Dec 9, 2025"]);
  });

  it("names a person it does not know someone", () => {
    const lines = describeNoteChanges([change("note", "dbid:new", at(9))], getName, NOW);

    expect(lines).toEqual(["Notes updated by someone on Dec 9"]);
  });
});

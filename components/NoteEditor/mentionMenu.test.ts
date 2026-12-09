import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { mentionCompletions, peopleFacet } from "@/components/NoteEditor/mentionMenu";
import { Person } from "@/utils/types";

const PEOPLE: Person[] = [
  { accountId: "dbid:sam", name: "Sam Lee" },
  { accountId: "dbid:alex", name: "Alex" },
];

/**
 * The menu's result with the cursor at the end of `text`
 */
function complete(text: string, people = PEOPLE) {
  const state = EditorState.create({ doc: text, extensions: [peopleFacet.of(people)] });
  return mentionCompletions(new CompletionContext(state, text.length, false));
}

describe("mentionCompletions", () => {
  it("lists everyone after an @", () => {
    const result = complete("Ask @");

    expect(result?.from).toBe(5);
    expect(result?.options.map((option) => option.label)).toEqual(["Sam Lee", "Alex"]);
  });

  it("starts after the @ so the typed text filters the list", () => {
    expect(complete("Ask @Sam L")?.from).toBe(5);
    expect(complete("@al")?.from).toBe(1);
  });

  it("opens nothing for an @ inside a word, such as an email address", () => {
    expect(complete("mail sam@")).toBeNull();
  });

  it("opens nothing in a tag that is already there", () => {
    expect(complete("@[Sam")).toBeNull();
  });

  it("opens nothing without an @ or without people", () => {
    expect(complete("Ask Sam")).toBeNull();
    expect(complete("Ask @", [])).toBeNull();
  });
});

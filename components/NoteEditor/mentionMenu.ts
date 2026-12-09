import {
  autocompletion,
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import { Facet } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

import { formatMention } from "@/utils/mentions";

/*
 * The "@" menu: typing "@" lists the people who can be tagged, more letters
 * filter the list, and Enter or a click puts in a tag such as
 * "@[Sam Lee](dbid:AAH4f…)". Escape closes the list.
 */

export type MentionPerson = { accountId: string; name: string };

/**
 * The people the "@" menu lists. With none, typing "@" opens nothing.
 */
export const peopleFacet = Facet.define<
  readonly MentionPerson[],
  readonly MentionPerson[]
>({
  combine: (values) => (values.length ? values[values.length - 1] : []),
});

// The text typed after "@", such as "Sam Le". Brackets and parentheses end
// it, so the "@" of a tag that is already there opens nothing.
const QUERY = /^[^@\n[\]()]*$/;

function insertMention(person: MentionPerson) {
  return (view: EditorView, _completion: Completion, from: number, to: number) => {
    // `from` is after the "@", which the tag replaces too
    const insert = `${formatMention(person.name, person.accountId)} `;
    view.dispatch({
      changes: { from: from - 1, insert, to },
      selection: { anchor: from - 1 + insert.length },
      userEvent: "input.complete",
    });
  };
}

/**
 * The menu's options for the text before the cursor, or null when the
 * cursor is not after an "@" that starts a word
 */
export function mentionCompletions(context: CompletionContext): CompletionResult | null {
  const people = context.state.facet(peopleFacet);
  if (!people.length) return null;

  // "@" then the query, such as "@Sam Le"
  const match = context.matchBefore(/@[^@\n[\]()]*/);
  if (!match) return null;

  // An "@" after a letter or number is part of something else, such as an
  // email address
  const before = context.state.sliceDoc(match.from - 1, match.from);
  if (/\w/.test(before)) return null;

  return {
    from: match.from + 1,
    options: people.map((person) => ({
      apply: insertMention(person),
      label: person.name,
      type: "mention",
    })),
    validFor: QUERY,
  };
}

export const mentionMenu = autocompletion({
  icons: false,
  override: [mentionCompletions],
});

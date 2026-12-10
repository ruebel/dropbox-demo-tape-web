import { TrackNoteField } from "@/utils/types";
import { format } from "date-fns/format";
import { isSameDay } from "date-fns/isSameDay";
import { isSameYear } from "date-fns/isSameYear";

// One text someone changed, from its entry
export type NoteChange = {
  field: TrackNoteField;
  // An ISO time
  updatedAt: string;
  // A Dropbox account id
  updatedBy: string;
};

const FIELD_ORDER: TrackNoteField[] = ["note", "lyrics", "chords"];

const FIELD_NAMES: Record<TrackNoteField, string> = {
  chords: "chords",
  lyrics: "lyrics",
  note: "notes",
};

/**
 * "notes", "notes and lyrics", or "notes, lyrics, and chords"
 */
function joinFields(fields: TrackNoteField[]) {
  const names = FIELD_ORDER.filter((field) => fields.includes(field)).map(
    (field) => FIELD_NAMES[field]
  );
  if (names.length < 3) return names.join(" and ");
  return `${names[0]}, ${names[1]}, and ${names[2]}`;
}

/**
 * "Dec 9", with the year when it is not this year: "Dec 9, 2025"
 */
export function formatDay(date: Date, now: Date) {
  return format(date, isSameYear(date, now) ? "MMM d" : "MMM d, yyyy");
}

/**
 * Says who changed which texts and when, one line per person and day,
 * newest first: "Notes and lyrics updated by Sam Lee on Dec 9". A person
 * without a known name is "someone".
 */
export function describeNoteChanges(
  changes: NoteChange[],
  getName: (accountId: string) => string | undefined,
  now = new Date()
) {
  const groups: { changes: NoteChange[]; date: Date }[] = [];
  const newestFirst = [...changes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  for (const change of newestFirst) {
    const date = new Date(change.updatedAt);
    const group = groups.find(
      (g) => g.changes[0].updatedBy === change.updatedBy && isSameDay(g.date, date)
    );
    if (group) group.changes.push(change);
    else groups.push({ changes: [change], date });
  }

  return groups.map(({ changes: group, date }) => {
    const fields = joinFields(group.map((change) => change.field));
    const name = getName(group[0].updatedBy) ?? "someone";
    const text = `${fields} updated by ${name} on ${formatDay(date, now)}`;
    return text[0].toUpperCase() + text.slice(1);
  });
}

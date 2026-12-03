import {
  readTrackNotes,
  TrackRef,
  TrackText,
  writeTrackNotes,
} from "@/utils/trackNotes";

type TrackField = keyof TrackText;

const FIELDS: TrackField[] = ["note", "lyrics"];

// The user's text that could not be merged, to show them so it is not lost
export type NotesConflict =
  // The user changed the file outside the track notes, such as a heading in
  // the Playlist tab. Their whole text.
  | { kind: "file"; text: string }
  // The user and someone else changed the same note or lyrics
  | {
      items: { field: TrackField; trackId: string; text: string }[];
      kind: "tracks";
    };

export type NotesMerge = {
  conflict: NotesConflict | null;
  // Their text with every change of the user's that could be merged
  text: string;
};

/**
 * Merges the user's edits into a newer version of the notes file that
 * someone else saved.
 *
 * `base` is the text the user started from, `mine` is the text with their
 * edits, and `theirs` is the newer text in Dropbox. Each note or lyrics that
 * only the user changed is applied to `theirs`. When both changed the same
 * note or lyrics, theirs is kept and the user's text goes in the conflict.
 * When the user changed anything outside the track notes, theirs is kept and
 * the user's whole text goes in the conflict.
 */
export function mergeNotes(
  base: string,
  mine: string,
  theirs: string,
  tracks: TrackRef[]
): NotesMerge {
  if (mine === base) return { conflict: null, text: theirs };

  const baseNotes = readTrackNotes(base, tracks);
  const myNotes = readTrackNotes(mine, tracks);
  const theirNotes = readTrackNotes(theirs, tracks);
  const read = (notes: Map<string, TrackText>, trackId: string, field: TrackField) =>
    notes.get(trackId)?.[field] ?? "";

  const changes: { field: TrackField; trackId: string; value: string }[] = [];
  for (const track of tracks) {
    for (const field of FIELDS) {
      const value = read(myNotes, track.id, field);
      if (value !== read(baseNotes, track.id, field)) {
        changes.push({ field, trackId: track.id, value });
      }
    }
  }

  // The user's changes to the track notes, made the same way the app makes
  // them, give back `mine` unless the user changed something else too
  const applyChanges = (text: string, list: typeof changes) =>
    list.reduce(
      (result, { field, trackId, value }) =>
        writeTrackNotes(result, tracks, trackId, { [field]: value }),
      text
    );
  if (applyChanges(base, changes) !== mine) {
    return { conflict: { kind: "file", text: mine }, text: theirs };
  }

  const merged: typeof changes = [];
  const items: { field: TrackField; trackId: string; text: string }[] = [];
  for (const change of changes) {
    const their = read(theirNotes, change.trackId, change.field);
    const original = read(baseNotes, change.trackId, change.field);
    if (their === original || their === change.value) {
      merged.push(change);
    } else {
      items.push({ field: change.field, text: change.value, trackId: change.trackId });
    }
  }

  return {
    conflict: items.length ? { items, kind: "tracks" } : null,
    text: applyChanges(theirs, merged),
  };
}

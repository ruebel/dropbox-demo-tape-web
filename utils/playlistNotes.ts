import { NoteEntry, PlaylistData, TrackNoteField, TrackNotes } from "@/utils/types";

/*
 * A playlist's track notes live in its .mix file, in `trackNotes`: up to
 * three texts per track (note, lyrics, chords), each with the time and the
 * person of the last change. `readBy` records which version of each entry
 * each person saw, so the app can show what changed since.
 */

export const TRACK_NOTE_FIELDS: TrackNoteField[] = ["note", "lyrics", "chords"];

// Who makes a change, and when, for the entries it writes
export type NoteAuthor = {
  accountId: string;
  // An ISO time
  now: string;
};

// The `updatedAt` of each entry the person saw, by entry key
export type SeenMarks = Record<string, string>;

/**
 * The key of a track's entry in `readBy`: "id:abc:lyrics"
 */
export function getEntryKey(trackId: string, field: TrackNoteField) {
  return `${trackId}:${field}`;
}

/**
 * Splits an entry key into its track id and field. Track ids have colons
 * too ("id:abc"), so the field is the text after the last colon.
 */
function parseEntryKey(key: string) {
  const at = key.lastIndexOf(":");
  return { field: key.slice(at + 1), trackId: key.slice(0, at) };
}

export function getEntry(
  data: PlaylistData,
  trackId: string,
  field: TrackNoteField
): NoteEntry | undefined {
  return data.trackNotes?.[trackId]?.[field];
}

function getEntryByKey(data: PlaylistData, key: string) {
  const { field, trackId } = parseEntryKey(key);
  return getEntry(data, trackId, field as TrackNoteField);
}

export function getEntryText(data: PlaylistData, trackId: string, field: TrackNoteField) {
  return getEntry(data, trackId, field)?.text ?? "";
}

// Text with only whitespace counts as no text
function normalize(text: string) {
  return text.trim() === "" ? "" : text;
}

/**
 * Sets or removes one entry. A track without entries leaves the map.
 */
function setEntry(
  trackNotes: Record<string, TrackNotes>,
  trackId: string,
  field: TrackNoteField,
  entry: NoteEntry | undefined
) {
  const { [field]: _removed, ...rest } = trackNotes[trackId] ?? {};
  const notes: TrackNotes = entry ? { ...rest, [field]: entry } : rest;
  const { [trackId]: _track, ...others } = trackNotes;
  return Object.keys(notes).length ? { ...others, [trackId]: notes } : others;
}

// One text the user changed. `base` is the text they started from.
export type NoteEdit = {
  base: string;
  field: TrackNoteField;
  text: string;
  trackId: string;
};

// The user's text for an entry that someone else changed too
export type NoteConflictItem = {
  field: TrackNoteField;
  text: string;
  trackId: string;
};

/**
 * Applies the user's edits to the latest playlist data. An edit is written
 * when the latest text is still its base text. When someone else changed
 * the text since, their text stays and the user's text goes in `conflicts`.
 * An edit whose text is already there changes nothing. Empty text removes
 * the entry. Returns `data` undefined when nothing changed.
 */
export function applyNoteEdits(
  data: PlaylistData,
  edits: NoteEdit[],
  { accountId, now }: NoteAuthor
) {
  let trackNotes = data.trackNotes ?? {};
  const conflicts: NoteConflictItem[] = [];

  for (const edit of edits) {
    const text = normalize(edit.text);
    const latest = getEntryText({ ...data, trackNotes }, edit.trackId, edit.field);
    if (latest === text) continue;

    if (latest !== normalize(edit.base)) {
      conflicts.push({ field: edit.field, text, trackId: edit.trackId });
      continue;
    }

    const entry = text ? { text, updatedAt: now, updatedBy: accountId } : undefined;
    trackNotes = setEntry(trackNotes, edit.trackId, edit.field, entry);
  }

  const hasChanged = trackNotes !== (data.trackNotes ?? {});
  return { conflicts, data: hasChanged ? { ...data, trackNotes } : undefined };
}

/**
 * Whether someone else changed the entry since the person last saw it. A
 * person without a `readBy` record has nothing unread: they have not opened
 * the playlist since the app started to record reads.
 */
export function isUnread(
  data: PlaylistData,
  accountId: string,
  trackId: string,
  field: TrackNoteField
) {
  const entry = getEntry(data, trackId, field);
  const seen = data.readBy?.[accountId];
  if (!entry || !seen || entry.updatedBy === accountId) return false;

  return seen[getEntryKey(trackId, field)] !== entry.updatedAt;
}

/**
 * Whether any of the track's entries is unread
 */
export function hasUnreadNotes(data: PlaylistData, accountId: string, trackId: string) {
  return TRACK_NOTE_FIELDS.some((field) => isUnread(data, accountId, trackId, field));
}

/**
 * The mark that records that the person saw the entry as it is now, or
 * null when the entry is not unread
 */
export function getSeenMark(
  data: PlaylistData,
  accountId: string,
  trackId: string,
  field: TrackNoteField
): SeenMarks | null {
  if (!isUnread(data, accountId, trackId, field)) return null;

  const entry = getEntry(data, trackId, field) as NoteEntry;
  return { [getEntryKey(trackId, field)]: entry.updatedAt };
}

/**
 * Marks every entry someone else wrote as seen, for a person's first
 * `readBy` record
 */
function getBaseline(data: PlaylistData, accountId: string): SeenMarks {
  const seen: SeenMarks = {};
  for (const [trackId, notes] of Object.entries(data.trackNotes ?? {})) {
    for (const field of TRACK_NOTE_FIELDS) {
      const entry = notes[field];
      if (entry && entry.updatedBy !== accountId) {
        seen[getEntryKey(trackId, field)] = entry.updatedAt;
      }
    }
  }
  return seen;
}

/**
 * Whether two sets of marks hold the same keys with the same values
 */
export function isSameMarks(a: Record<string, string>, b: Record<string, string>) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/**
 * Records in `readBy` that the person saw entries. Each mark holds the
 * `updatedAt` the entry had when it showed, so a mark for an entry that
 * changed since is dropped: the newer text is still unread. Drops the
 * person's marks for entries that no longer exist. A person without a
 * record first gets one with every current entry marked seen (see
 * isUnread). Returns undefined when nothing changed.
 */
export function applySeenMarks(
  data: PlaylistData,
  accountId: string,
  marks: SeenMarks
): PlaylistData | undefined {
  const current = data.readBy?.[accountId];
  const next: SeenMarks = {};

  for (const [key, updatedAt] of Object.entries(current ?? getBaseline(data, accountId))) {
    if (getEntryByKey(data, key)) next[key] = updatedAt;
  }
  for (const [key, updatedAt] of Object.entries(marks)) {
    if (getEntryByKey(data, key)?.updatedAt === updatedAt) next[key] = updatedAt;
  }

  if (current && isSameMarks(current, next)) return undefined;

  return { ...data, readBy: { ...data.readBy, [accountId]: next } };
}

/**
 * Gives the person a `readBy` record with every current entry marked seen,
 * when they have none. Returns undefined when they have one.
 */
export function withSeenBaseline(data: PlaylistData, accountId: string) {
  if (data.readBy?.[accountId]) return undefined;
  return applySeenMarks(data, accountId, {});
}

/**
 * Moves a track's notes and everyone's marks for them to another track id,
 * for a track whose file was replaced. The moved entries replace the same
 * entries of the new id. Returns undefined when the track has nothing to
 * move.
 */
export function moveTrackNotes(
  data: PlaylistData,
  fromId: string,
  toId: string
): PlaylistData | undefined {
  const notes = data.trackNotes?.[fromId];
  if (!notes || fromId === toId) return undefined;

  const { [fromId]: _moved, ...others } = data.trackNotes ?? {};
  const trackNotes = { ...others, [toId]: { ...others[toId], ...notes } };
  if (!data.readBy) return { ...data, trackNotes };

  const readBy = Object.fromEntries(
    Object.entries(data.readBy).map(([accountId, seen]) => {
      const next: SeenMarks = {};
      for (const [key, updatedAt] of Object.entries(seen)) {
        const { field, trackId } = parseEntryKey(key);
        if (trackId === fromId) {
          next[getEntryKey(toId, field as TrackNoteField)] = updatedAt;
        } else if (!(trackId === toId && field in notes)) {
          // A mark for an entry the move replaced no longer applies
          next[key] = updatedAt;
        }
      }
      return [accountId, next];
    })
  );

  return { ...data, readBy, trackNotes };
}

import { deleteNotes, downloadNotes } from "@/services/notes";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistAtom, refreshPlaylistAtom, updatePlaylistAtom } from "@/state/playlists";
import { currentUserAtom } from "@/state/users";
import { applyLegacyNotes } from "@/utils/legacyNotes";
import { NoteChange } from "@/utils/noteChanges";
import {
  applyNoteEdits,
  applySeenMarks,
  getEntry,
  getEntryKey,
  getEntryText,
  getSeenMark,
  isUnread,
  NoteConflictItem,
  NoteEdit,
  SeenMarks,
  TRACK_NOTE_FIELDS,
  withSeenBaseline,
} from "@/utils/playlistNotes";
import { PlaylistData, TrackNoteField } from "@/utils/types";
import { atom, Getter, Setter } from "jotai";
import { atomFamily } from "jotai-family";

/*
 * Track notes live in the playlist file (see utils/playlistNotes.ts), so the
 * saved text is in the cached playlist. Edits wait in `drafts` until a save
 * writes them to the playlist file. A download of the playlist never touches
 * the drafts, so it cannot drop what the user typed.
 *
 * Read marks (see `readBy` in PlaylistData) work the same way: an entry the
 * user saw waits in `seen` until a save writes it. The app counts it as seen
 * at once.
 */

// An edit that is not saved yet. `base` is the saved text the user started
// from, to find out at save time whether someone else changed it since.
export type NoteDraft = {
  base: string;
  field: TrackNoteField;
  text: string;
  trackId: string;
};

export type TrackNotesState = {
  // The user's texts from saves that could not write them, because someone
  // else changed the same text. Cleared when the user dismisses them.
  conflicts: NoteConflictItem[];
  // By entry key (see getEntryKey)
  drafts: Record<string, NoteDraft>;
  // The last save error, cleared when a save works
  error: unknown;
  isRefreshing: boolean;
  // True while a save of drafts runs. A save of only read marks does not
  // count, because the user did not change anything.
  isSaving: boolean;
  // Read marks that are not saved yet, by entry key
  seen: SeenMarks;
};

const INITIAL_STATE: TrackNotesState = {
  conflicts: [],
  drafts: {},
  error: null,
  isRefreshing: false,
  isSaving: false,
  seen: {},
};

/**
 * The drafts and save status of one playlist's notes, by playlist id
 */
export const trackNotesStateAtom = atomFamily((playlistId: string) => {
  const stateAtom = atom<TrackNotesState>(INITIAL_STATE);
  stateAtom.debugLabel = `trackNotesState(${playlistId})`;
  return stateAtom;
});

/**
 * Whether the notes have edits that are not saved yet
 */
export function hasUnsavedTrackNotes(state: TrackNotesState) {
  return Object.keys(state.drafts).length > 0;
}

/**
 * Whether the user saw entries that are not saved as seen yet
 */
export function hasUnsavedSeenMarks(state: TrackNotesState) {
  return Object.keys(state.seen).length > 0;
}

/**
 * The playlist data with the user's unsaved read marks in `readBy`
 */
function withUnsavedMarks(data: PlaylistData, accountId: string, seen: SeenMarks) {
  if (Object.keys(seen).length === 0) return data;
  return applySeenMarks(data, accountId, seen) ?? data;
}

/**
 * The texts someone else changed since the user saw them, by track id.
 * Tracks with none are not in the map. Empty before the user is known.
 */
export const unreadFieldsAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const unread = new Map<string, TrackNoteField[]>();
    const playlist = get(playlistAtom(playlistId));
    const accountId = get(currentUserAtom)?.account_id;
    if (!playlist || !accountId) return unread;

    const { seen } = get(trackNotesStateAtom(playlistId));
    const data = withUnsavedMarks(playlist.data, accountId, seen);
    for (const trackId of Object.keys(data.trackNotes ?? {})) {
      const fields = TRACK_NOTE_FIELDS.filter((field) =>
        isUnread(data, accountId, trackId, field)
      );
      if (fields.length) unread.set(trackId, fields);
    }
    return unread;
  })
);

/**
 * Who changed each unread text and when, by track id. Tracks without
 * unread texts are not in the map.
 */
export const unreadChangesAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const changes = new Map<string, NoteChange[]>();
    const data = get(playlistAtom(playlistId))?.data;
    if (!data) return changes;

    get(unreadFieldsAtom(playlistId)).forEach((fields, trackId) => {
      const list = fields.flatMap((field) => {
        const entry = getEntry(data, trackId, field);
        return entry ? [{ field, updatedAt: entry.updatedAt, updatedBy: entry.updatedBy }] : [];
      });
      if (list.length) changes.set(trackId, list);
    });
    return changes;
  })
);

type SeenEntry = {
  field: TrackNoteField;
  playlistId: string;
  trackId: string;
};

/**
 * Records that the user saw one of a track's texts as it is now. Does
 * nothing when it is not unread.
 */
export const markSeenAtom = atom(null, (get, set, { field, playlistId, trackId }: SeenEntry) => {
  const playlist = get(playlistAtom(playlistId));
  const accountId = get(currentUserAtom)?.account_id;
  if (!playlist || !accountId) return;

  const stateAtom = trackNotesStateAtom(playlistId);
  const { seen } = get(stateAtom);
  const data = withUnsavedMarks(playlist.data, accountId, seen);
  const mark = getSeenMark(data, accountId, trackId, field);
  if (mark) set(stateAtom, (state) => ({ ...state, seen: { ...state.seen, ...mark } }));
});

// A track's texts as the editors show them, with the drafts
export type TrackTexts = Partial<Record<TrackNoteField, string>>;

/**
 * Each track's texts, with the user's unsaved edits, by track id. Tracks
 * without text are not in the map.
 */
export const trackTextsAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const data = get(playlistAtom(playlistId))?.data;
    const { drafts } = get(trackNotesStateAtom(playlistId));
    const texts = new Map<string, TrackTexts>();

    const put = (trackId: string, field: TrackNoteField, text: string) => {
      const current = texts.get(trackId) ?? {};
      const { [field]: _old, ...rest } = current;
      const next = text ? { ...rest, [field]: text } : rest;
      if (Object.keys(next).length) texts.set(trackId, next);
      else texts.delete(trackId);
    };

    for (const [trackId, notes] of Object.entries(data?.trackNotes ?? {})) {
      for (const field of TRACK_NOTE_FIELDS) {
        const text = notes[field]?.text;
        if (text) put(trackId, field, text);
      }
    }
    for (const draft of Object.values(drafts)) {
      put(draft.trackId, draft.field, draft.text.trim() ? draft.text : "");
    }

    return texts;
  })
);

type TrackNoteEdit = {
  field: TrackNoteField;
  playlistId: string;
  text: string;
  trackId: string;
};

/**
 * Changes one of a track's texts, without saving. Text that goes back to
 * the saved text leaves nothing to save.
 */
export const editTrackNoteAtom = atom(
  null,
  (get, set, { field, playlistId, text, trackId }: TrackNoteEdit) => {
    const data = get(playlistAtom(playlistId))?.data;
    if (!data) return;

    const key = getEntryKey(trackId, field);
    const stateAtom = trackNotesStateAtom(playlistId);
    const { drafts } = get(stateAtom);
    const base = drafts[key]?.base ?? getEntryText(data, trackId, field);
    const { [key]: _old, ...others } = drafts;
    const next = text === base ? others : { ...others, [key]: { base, field, text, trackId } };

    set(stateAtom, (state) => ({ ...state, drafts: next }));
  }
);

// The last save queued for each playlist. Each store gets its own map.
const notesSaveQueuesAtom = atom(() => new Map<string, Promise<void>>());

/**
 * Saves a playlist's drafts and read marks in its playlist file. Saves to
 * the same playlist run one at a time, and each one takes the drafts and
 * marks there are when it starts. Never throws: a failed save keeps them,
 * and sets `error` when there were drafts.
 *
 * A text someone else changed since the user started from it keeps their
 * version: the user's text goes in `conflicts` and its draft is dropped, so
 * the editor shows their text. A text the user changed again during the
 * save stays a draft, with the saved text as its new base.
 */
export const saveTrackNotesAtom = atom(null, (get, set, playlistId: string) => {
  const queues = get(notesSaveQueuesAtom);
  const previous = queues.get(playlistId) ?? Promise.resolve();
  const save = previous
    // An unexpected failure must not block the saves queued after it
    .catch(() => {})
    .then(() => saveNow(get, set, playlistId));

  queues.set(playlistId, save);
  return save;
});

async function saveNow(get: Getter, set: Setter, playlistId: string) {
  const stateAtom = trackNotesStateAtom(playlistId);
  const { drafts, seen } = get(stateAtom);
  const edits: NoteEdit[] = Object.values(drafts);
  const hasDrafts = edits.length > 0;
  const hasMarks = Object.keys(seen).length > 0;
  if (!hasDrafts && !hasMarks) return;

  if (hasDrafts) set(stateAtom, (state) => ({ ...state, isSaving: true }));

  try {
    const accountId = get(currentUserAtom)?.account_id;
    if (!accountId) throw new Error("Can't save notes before the user is known");

    // The update can run again on a newer playlist, so the conflicts are
    // the ones of its last run
    let conflicts: NoteConflictItem[] = [];
    await set(updatePlaylistAtom, {
      playlistId,
      update: (latest) => {
        const result = applyNoteEdits(latest.data, edits, {
          accountId,
          now: new Date().toISOString(),
        });
        conflicts = result.conflicts;
        const edited = result.data ?? latest.data;
        const marked = hasMarks ? applySeenMarks(edited, accountId, seen) : undefined;
        const data = marked ?? result.data;
        return data && { ...latest, data };
      },
    });

    const saved = get(playlistAtom(playlistId))?.data;
    const conflictKeys = new Set(conflicts.map((c) => getEntryKey(c.trackId, c.field)));

    set(stateAtom, (state) => {
      const next = { ...state.drafts };
      const newConflicts = [...state.conflicts];
      for (const [key, sent] of Object.entries(drafts)) {
        const current = next[key];
        if (!current) continue;

        if (conflictKeys.has(key)) {
          // Their text stays. The user's latest text is in the message.
          newConflicts.push({ field: sent.field, text: current.text, trackId: sent.trackId });
          delete next[key];
        } else if (current.text === sent.text) {
          delete next[key];
        } else {
          const base = saved ? getEntryText(saved, sent.trackId, sent.field) : sent.text;
          next[key] = { ...current, base };
        }
      }

      // A mark that changed during the save is for a newer version
      const nextSeen = { ...state.seen };
      for (const [key, updatedAt] of Object.entries(seen)) {
        if (nextSeen[key] === updatedAt) delete nextSeen[key];
      }

      return {
        ...state,
        conflicts: newConflicts,
        drafts: next,
        error: hasDrafts ? null : state.error,
        isSaving: hasDrafts ? false : state.isSaving,
        seen: nextSeen,
      };
    });
  } catch (error) {
    logError(error as Error);
    if (hasDrafts) set(stateAtom, (state) => ({ ...state, error, isSaving: false }));
  }
}

/**
 * Hides the conflict message
 */
export const dismissTrackNoteConflictsAtom = atom(null, (_get, set, playlistId: string) => {
  set(trackNotesStateAtom(playlistId), (state) => ({ ...state, conflicts: [] }));
});

// The refresh running for each playlist. Each store gets its own map.
const refreshesAtom = atom(() => new Map<string, Promise<void>>());

/**
 * Downloads a playlist again, to show notes someone else saved since the
 * last sync. A playlist still linked to an old markdown notes file gets the
 * file's notes, and the file is deleted. A user who has never opened the
 * playlist's notes gets a `readBy` record with every entry seen, so only
 * later changes show as unread. A refresh that is already running is not
 * started again. Never throws: a failed refresh is logged and keeps the
 * cached playlist.
 */
export const refreshTrackNotesAtom = atom(null, (get, set, playlistId: string) => {
  const refreshes = get(refreshesAtom);
  const running = refreshes.get(playlistId);
  if (running) return running;

  const stateAtom = trackNotesStateAtom(playlistId);
  set(stateAtom, (state) => ({ ...state, isRefreshing: true }));

  const refresh = (async () => {
    try {
      const playlist = await set(refreshPlaylistAtom, playlistId);
      if (playlist.data.notes) await convertNotesFile(get, set, playlistId);
      await addSeenBaseline(get, set, playlistId);
    } catch (error) {
      logError(error as Error);
    } finally {
      refreshes.delete(playlistId);
      set(stateAtom, (state) => ({ ...state, isRefreshing: false }));
    }
  })();

  refreshes.set(playlistId, refresh);
  return refresh;
});

/**
 * Moves the notes of the playlist's linked markdown file into the playlist
 * file, drops the link, and deletes the markdown file. The notes get the
 * time and the person of the file's last change, or the current user when
 * Dropbox does not say who. The file is deleted only after the playlist
 * saved. A link to a file that is gone is dropped.
 */
async function convertNotesFile(get: Getter, set: Setter, playlistId: string) {
  const link = get(playlistAtom(playlistId))?.data.notes;
  const accountId = get(currentUserAtom)?.account_id;
  if (!link || !accountId) return;

  const dbx = get(dbxAtom);
  const file = await downloadNotes(dbx, link.id);

  await set(updatePlaylistAtom, {
    playlistId,
    update: (latest) => {
      // Someone else converted it in the meantime
      if (latest.data.notes?.id !== link.id) return undefined;

      if (!file) {
        const { notes: _link, ...data } = latest.data;
        return { ...latest, data };
      }
      const author = { accountId: file.modifiedBy ?? accountId, now: file.modifiedAt };
      return { ...latest, data: applyLegacyNotes(latest.data, file.text, author) };
    },
  });

  if (file) await deleteNotes(dbx, link.id);
}

/**
 * Saves a `readBy` record with every entry seen for a user who has none
 */
async function addSeenBaseline(get: Getter, set: Setter, playlistId: string) {
  const accountId = get(currentUserAtom)?.account_id;
  if (!accountId) return;

  await set(updatePlaylistAtom, {
    playlistId,
    update: (latest) => {
      const data = withSeenBaseline(latest.data, accountId);
      return data && { ...latest, data };
    },
  });
}

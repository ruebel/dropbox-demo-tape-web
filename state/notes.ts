import {
  createNotes,
  downloadNotes,
  getDefaultNotesPath,
  NotesFileMeta,
  saveNotes,
} from "@/api/notes";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom, rootStorageAtom } from "@/state/dropbox";
import { playlistAtom, updatePlaylistAtom } from "@/state/playlists";
import { isPathConflictError } from "@/utils/error";
import { mergeNotes, NotesConflict } from "@/utils/notesMerge";
import {
  newNotesFile,
  readTrackNotes,
  TrackText,
  writeTrackNotes,
} from "@/utils/trackNotes";
import { NotesSettings, Playlist } from "@/utils/types";
import { atom, Getter, Setter } from "jotai";
import { atomFamily } from "jotai-family";

/*
 * A playlist's notes file is the one source of truth for its tracks' notes
 * and lyrics. Each edit changes `text` at once, so every editor on the page
 * shows it. A save, when an editor loses focus, uploads `text`.
 */

export type NotesStatus = "idle" | "loading" | "ready" | "error";

export type NotesState = {
  // The user's text from the last save that could not merge it, to show
  // them. Cleared when they dismiss it.
  conflict: NotesConflict | null;
  // The last load or save error, cleared when a load or save works
  error: unknown;
  // The notes file in Dropbox, at the revision of `savedText`. Null when the
  // playlist has no notes file yet.
  file: NotesFileMeta | null;
  isSaving: boolean;
  // The text as last downloaded or saved
  savedText: string;
  status: NotesStatus;
  // The text with the user's edits
  text: string;
};

const INITIAL_STATE: NotesState = {
  conflict: null,
  error: null,
  file: null,
  isSaving: false,
  savedText: "",
  status: "idle",
  text: "",
};

/**
 * The notes file of one playlist, by playlist id
 */
export const notesStateAtom = atomFamily((playlistId: string) => {
  const stateAtom = atom<NotesState>(INITIAL_STATE);
  stateAtom.debugLabel = `notesState(${playlistId})`;
  return stateAtom;
});

/**
 * Whether the notes have edits that are not saved yet
 */
export function hasUnsavedNotes(state: NotesState) {
  return state.text !== state.savedText;
}

function getPlaylistPath(playlist: Playlist) {
  return playlist.meta.path_display ?? playlist.meta.path;
}

/**
 * Downloads a playlist's notes file: the linked file, or a file at the
 * default path next to the playlist, which a user may have started in
 * another editor. Finding a file at the default path does not link it: the
 * first save does. Does nothing while there are unsaved edits, so a load
 * never drops them. A failed reload keeps the notes it had.
 */
export const loadNotesAtom = atom(
  null,
  async (get, set, playlistId: string) => {
    const playlist = get(playlistAtom(playlistId));
    const stateAtom = notesStateAtom(playlistId);
    if (!playlist || hasUnsavedNotes(get(stateAtom))) return;

    // A reload keeps the notes it has on screen while it downloads
    set(stateAtom, (state) =>
      state.status === "ready" ? state : { ...state, status: "loading" }
    );

    try {
      const found = await downloadNotes(
        get(dbxAtom),
        playlist.data.notes?.id ?? getDefaultNotesPath(getPlaylistPath(playlist))
      );
      const text = found?.text ?? "";
      const file = found ? { id: found.id, path: found.path, rev: found.rev } : null;

      // The user started editing during a reload: keep their edits
      if (hasUnsavedNotes(get(stateAtom))) return;

      set(stateAtom, (state) => ({
        ...state,
        error: null,
        file,
        savedText: text,
        status: "ready",
        text,
      }));
    } catch (error) {
      logError(error as Error);
      // A failed reload keeps the notes it has, without an error, so an
      // error on loaded notes always means a save failed
      set(stateAtom, (state) =>
        state.status === "ready" ? state : { ...state, error, status: "error" }
      );
    }
  }
);

/**
 * Each track's note and lyrics, by track id. Tracks without a section are
 * not in the map.
 */
export const trackNotesAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const tracks = get(playlistAtom(playlistId))?.data.tracks ?? [];
    return readTrackNotes(get(notesStateAtom(playlistId)).text, tracks);
  })
);

/**
 * Where the notes file is, or where it goes by default, for display
 */
export const notesPathAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const playlist = get(playlistAtom(playlistId));
    if (!playlist) return "";

    return (
      get(notesStateAtom(playlistId)).file?.path ??
      playlist.data.notes?.path ??
      getDefaultNotesPath(getPlaylistPath(playlist))
    );
  })
);

type TrackNotesEdit = {
  playlistId: string;
  trackId: string;
  update: Partial<TrackText>;
};

/**
 * Changes one track's note or lyrics in the notes text, without saving. A
 * playlist without a notes file gets one that starts with its title.
 */
export const editTrackNotesAtom = atom(
  null,
  (get, set, { playlistId, trackId, update }: TrackNotesEdit) => {
    const playlist = get(playlistAtom(playlistId));
    const stateAtom = notesStateAtom(playlistId);
    const state = get(stateAtom);
    if (!playlist || state.status !== "ready") return;

    const isNewFile = !state.file && state.text === "";
    const start = isNewFile ? newNotesFile(playlist.data.title) : state.text;
    let text = writeTrackNotes(start, playlist.data.tracks, trackId, update);
    // Nothing to save until a track has text
    if (!state.file && text === newNotesFile(playlist.data.title)) text = "";

    set(stateAtom, { ...state, text });
  }
);

/**
 * Replaces the whole notes text, without saving, for the editor of the whole
 * file
 */
export const editNotesTextAtom = atom(
  null,
  (get, set, { playlistId, text }: { playlistId: string; text: string }) => {
    const stateAtom = notesStateAtom(playlistId);
    const state = get(stateAtom);
    if (state.status !== "ready") return;

    set(stateAtom, { ...state, text });
  }
);

// The last save queued for each playlist. Each store gets its own map.
const notesSaveQueuesAtom = atom(() => new Map<string, Promise<void>>());

/**
 * Saves a playlist's notes text when it has unsaved edits. Saves to the same
 * playlist run one at a time. The first save creates the notes file at the
 * default path, or saves to the file found there, and links the file to the
 * playlist.
 *
 * When someone else changed the file since it was read, downloads their
 * version, merges the user's edits into it (see `mergeNotes`), and saves
 * again, up to MAX_SAVE_ATTEMPTS times. Edits that could not be merged go
 * in `conflict`. Never throws: a failed save keeps the edits and sets
 * `error`.
 */
export const saveNotesAtom = atom(null, (get, set, playlistId: string) => {
  const queues = get(notesSaveQueuesAtom);
  const previous = queues.get(playlistId) ?? Promise.resolve();
  const save = previous
    // An unexpected failure must not block the saves queued after it
    .catch(() => {})
    .then(() => saveNow(get, set, playlistId));

  queues.set(playlistId, save);
  return save;
});

// How many times a save tries again after someone else changed the file
const MAX_SAVE_ATTEMPTS = 3;

async function saveNow(get: Getter, set: Setter, playlistId: string) {
  const stateAtom = notesStateAtom(playlistId);
  const start = get(stateAtom);
  if (!get(playlistAtom(playlistId)) || start.status !== "ready" || !hasUnsavedNotes(start)) {
    return;
  }

  const dbx = get(dbxAtom);
  set(stateAtom, (current) => ({ ...current, isSaving: true }));

  try {
    for (let attempt = 1; ; attempt++) {
      const playlist = get(playlistAtom(playlistId)) as Playlist;
      const defaultPath = getDefaultNotesPath(getPlaylistPath(playlist));
      const state = get(stateAtom);
      const { text } = state;

      try {
        const file = state.file
          ? await saveNotes(dbx, state.file.id, text, state.file.rev)
          : await createNotes(dbx, defaultPath, text);

        // The user may have typed more during the upload, which stays unsaved
        set(stateAtom, (current) => ({
          ...current,
          error: null,
          file,
          isSaving: false,
          savedText: text,
        }));
        await linkNotesFile(set, playlistId, file);
        return;
      } catch (error) {
        if (!isPathConflictError(error) || attempt === MAX_SAVE_ATTEMPTS) throw error;
      }

      // Someone else changed the file, or created one at the default path
      const theirs = await downloadNotes(dbx, state.file?.id ?? defaultPath);
      if (!theirs) {
        // They deleted the file: the next attempt creates it again
        set(stateAtom, (current) => ({ ...current, file: null, savedText: "" }));
        continue;
      }

      const latest = get(stateAtom);
      // A new file starts with the playlist's title, so that is what the
      // user's first edits started from
      const base = latest.file || latest.savedText
        ? latest.savedText
        : newNotesFile(playlist.data.title);
      const merged = mergeNotes(base, latest.text, theirs.text, playlist.data.tracks);

      set(stateAtom, (current) => ({
        ...current,
        conflict: merged.conflict ?? current.conflict,
        file: { id: theirs.id, path: theirs.path, rev: theirs.rev },
        savedText: theirs.text,
        text: merged.text,
      }));

      if (merged.text === theirs.text) {
        // Nothing of the user's is left to save
        set(stateAtom, (current) => ({ ...current, error: null, isSaving: false }));
        return;
      }
    }
  } catch (error) {
    if (!isPathConflictError(error)) logError(error as Error);
    set(stateAtom, (current) => ({ ...current, error, isSaving: false }));
  }
}

/**
 * Hides the conflict message
 */
export const dismissNotesConflictAtom = atom(null, (_get, set, playlistId: string) => {
  set(notesStateAtom(playlistId), (state) => ({ ...state, conflict: null }));
});

/**
 * Saves the notes file's id and current path in the playlist, when they
 * changed. A failure is only logged: the notes are saved, and the next save
 * tries again.
 */
async function linkNotesFile(set: Setter, playlistId: string, file: NotesFileMeta) {
  try {
    await set(updatePlaylistAtom, {
      playlistId,
      update: (latest) => {
        const linked = latest.data.notes;
        if (linked?.id === file.id && linked.path === file.path) return undefined;

        return {
          ...latest,
          data: { ...latest.data, notes: { id: file.id, path: file.path } },
        };
      },
    });
  } catch (error) {
    logError(error as Error);
  }
}

export const DEFAULT_PANEL_WIDTH = 380;

const DEFAULT_SETTINGS: NotesSettings = {
  editorMode: "preview",
  isPanelOpen: true,
  panelTab: "playlist",
  panelWidth: DEFAULT_PANEL_WIDTH,
  trackMode: "note",
};

/**
 * The side panel's settings, kept in the local cache so they stay after a
 * reload
 */
export const notesSettingsAtom = atom(
  (get) => ({ ...DEFAULT_SETTINGS, ...get(rootStorageAtom)?.notesSettings }),
  (get, set, update: Partial<NotesSettings>) => {
    const root = get(rootStorageAtom);
    set(rootStorageAtom, {
      ...root,
      notesSettings: { ...root?.notesSettings, ...update },
    });
  }
);

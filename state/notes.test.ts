import { DropboxResponseError } from "dropbox";
import { createStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/api/file";
import { createNotes, downloadNotes, saveNotes } from "@/api/notes";
import { logError } from "@/hooks/useErrorTracking";
import {
  dismissNotesConflictAtom,
  editNotesTextAtom,
  editTrackNotesAtom,
  hasUnsavedNotes,
  loadNotesAtom,
  notesPathAtom,
  notesSettingsAtom,
  notesStateAtom,
  saveNotesAtom,
  trackNotesAtom,
} from "@/state/notes";
import { playlistsAtom } from "@/state/playlists";
import { Playlist, PlaylistTrack } from "@/utils/types";

vi.mock("@/api/notes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/notes")>()),
  createNotes: vi.fn(),
  downloadNotes: vi.fn(),
  saveNotes: vi.fn(),
}));
vi.mock("@/api/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

// The last change a downloaded notes file reports
const LAST_CHANGE = { modifiedAt: "2026-11-20T09:00:00Z", modifiedBy: undefined };

const PLAYLIST_ID = "id:playlist";
const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const second = { id: "id:second", name: "Second Song.mp3" } as PlaylistTrack;

const NOTES = `# Demos

## Intro
<!-- track: id:intro -->

Needs more bass.
`;

const FILE = { id: "id:notes", path: "/Band/Demos.md", rev: "r1" };

function makePlaylist(notes?: Playlist["data"]["notes"]) {
  return {
    data: { artist: "Band", notes, title: "Demos", tracks: [intro, second] },
    meta: { id: PLAYLIST_ID, path: "/Band/Demos.mix", path_display: "/Band/Demos.mix" },
  } as unknown as Playlist;
}

function makeStore(notes?: Playlist["data"]["notes"]) {
  const store = createStore();
  store.set(playlistsAtom, [makePlaylist(notes)]);
  return store;
}

const getState = (store: ReturnType<typeof createStore>) =>
  store.get(notesStateAtom(PLAYLIST_ID));

async function loadedStore(text = NOTES, notes = { id: FILE.id, path: FILE.path }) {
  const store = makeStore(notes);
  vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, text });
  await store.set(loadNotesAtom, PLAYLIST_ID);
  return store;
}

function conflict() {
  return new DropboxResponseError(409, {}, { error_summary: "path/conflict/file/.." });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(uploadFile).mockImplementation(async (_dbx, _data, path) => ({
    id: PLAYLIST_ID,
    path_display: path,
  }) as never);
});

describe("loadNotesAtom", () => {
  it("downloads the linked notes file by id", async () => {
    const store = await loadedStore();

    expect(downloadNotes).toHaveBeenCalledWith(expect.anything(), "id:notes");
    expect(getState(store)).toMatchObject({
      file: FILE,
      savedText: NOTES,
      status: "ready",
      text: NOTES,
    });
  });

  it("looks for a file at the default path when no file is linked", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, text: NOTES });

    await store.set(loadNotesAtom, PLAYLIST_ID);

    expect(downloadNotes).toHaveBeenCalledWith(expect.anything(), "/Band/Demos.md");
    expect(getState(store).file).toEqual(FILE);
  });

  it("is ready with empty text when there is no notes file", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue(null);

    await store.set(loadNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({ file: null, status: "ready", text: "" });
  });

  it("keeps the error when the download fails", async () => {
    const store = makeStore();
    const error = new TypeError("Failed to fetch");
    vi.mocked(downloadNotes).mockRejectedValue(error);

    await store.set(loadNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({ error, status: "error" });
    expect(logError).toHaveBeenCalledWith(error);
  });

  it("keeps the notes on screen while it reloads them", async () => {
    const store = await loadedStore();
    let finish = () => {};
    vi.mocked(downloadNotes).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ...LAST_CHANGE, ...FILE, rev: "r2", text: "# Changed\n" });
        })
    );

    const reload = store.set(loadNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({ status: "ready", text: NOTES });
    finish();
    await reload;
    expect(getState(store)).toMatchObject({ status: "ready", text: "# Changed\n" });
  });

  it("keeps edits made during a reload", async () => {
    const store = await loadedStore();
    let finish = () => {};
    vi.mocked(downloadNotes).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ...LAST_CHANGE, ...FILE, rev: "r2", text: "# Changed\n" });
        })
    );

    const reload = store.set(loadNotesAtom, PLAYLIST_ID);
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# Mine\n" });
    finish();
    await reload;

    expect(getState(store)).toMatchObject({ savedText: NOTES, text: "# Mine\n" });
  });

  it("keeps the notes it had when a reload fails", async () => {
    const store = await loadedStore();
    const error = new TypeError("Failed to fetch");
    vi.mocked(downloadNotes).mockRejectedValue(error);

    await store.set(loadNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({ error: null, status: "ready", text: NOTES });
    expect(logError).toHaveBeenCalledWith(error);
  });

  it("does not drop unsaved edits", async () => {
    const store = await loadedStore();
    store.set(editTrackNotesAtom, {
      playlistId: PLAYLIST_ID,
      trackId: intro.id,
      update: { note: "Edited" },
    });

    await store.set(loadNotesAtom, PLAYLIST_ID);

    expect(downloadNotes).toHaveBeenCalledTimes(1);
    expect(store.get(trackNotesAtom(PLAYLIST_ID)).get(intro.id)?.note).toBe("Edited");
  });
});

describe("trackNotesAtom", () => {
  it("reads each track's note and lyrics from the text", async () => {
    const store = await loadedStore();

    expect(Object.fromEntries(store.get(trackNotesAtom(PLAYLIST_ID)))).toEqual({
      "id:intro": { lyrics: "", note: "Needs more bass." },
    });
  });
});

describe("notesPathAtom", () => {
  it("is the default path before the playlist has a notes file", () => {
    expect(makeStore().get(notesPathAtom(PLAYLIST_ID))).toBe("/Band/Demos.md");
  });

  it("is the linked file's path", () => {
    const store = makeStore({ id: "id:notes", path: "/Moved/Demos.md" });

    expect(store.get(notesPathAtom(PLAYLIST_ID))).toBe("/Moved/Demos.md");
  });
});

describe("editTrackNotesAtom", () => {
  it("changes the track's section in the text without saving", async () => {
    const store = await loadedStore();

    store.set(editTrackNotesAtom, {
      playlistId: PLAYLIST_ID,
      trackId: second.id,
      update: { lyrics: "La la" },
    });

    expect(getState(store).text).toBe(
      `${NOTES}\n## Second Song\n<!-- track: id:second -->\n\n### Lyrics\n\nLa la\n`
    );
    expect(hasUnsavedNotes(getState(store))).toBe(true);
    expect(saveNotes).not.toHaveBeenCalled();
  });

  it("starts a new file with the playlist title", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue(null);
    await store.set(loadNotesAtom, PLAYLIST_ID);

    store.set(editTrackNotesAtom, {
      playlistId: PLAYLIST_ID,
      trackId: intro.id,
      update: { note: "First" },
    });

    expect(getState(store).text).toBe(
      "# Demos\n\n## Intro\n<!-- track: id:intro -->\n\nFirst\n"
    );
  });

  it("leaves nothing to save when a new file's only note is emptied", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue(null);
    await store.set(loadNotesAtom, PLAYLIST_ID);
    const edit = (note: string) =>
      store.set(editTrackNotesAtom, {
        playlistId: PLAYLIST_ID,
        trackId: intro.id,
        update: { note },
      });

    edit("First");
    edit("");

    expect(hasUnsavedNotes(getState(store))).toBe(false);
  });

  it("does nothing before the notes are loaded", () => {
    const store = makeStore();

    store.set(editTrackNotesAtom, {
      playlistId: PLAYLIST_ID,
      trackId: intro.id,
      update: { note: "Too early" },
    });

    expect(getState(store).text).toBe("");
  });
});

describe("editNotesTextAtom", () => {
  it("replaces the whole text without saving", async () => {
    const store = await loadedStore();

    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });

    expect(getState(store).text).toBe("# New\n");
    expect(saveNotes).not.toHaveBeenCalled();
  });
});

describe("saveNotesAtom", () => {
  it("saves the edits to the file at the revision it read", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    vi.mocked(saveNotes).mockResolvedValue({ ...FILE, rev: "r2" });

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(saveNotes).toHaveBeenCalledWith(expect.anything(), "id:notes", "# New\n", "r1");
    expect(getState(store)).toMatchObject({
      error: null,
      file: { ...FILE, rev: "r2" },
      isSaving: false,
      savedText: "# New\n",
    });
  });

  it("does nothing without unsaved edits", async () => {
    const store = await loadedStore();

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(saveNotes).not.toHaveBeenCalled();
    expect(createNotes).not.toHaveBeenCalled();
  });

  it("creates the file at the default path and links it to the playlist", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue(null);
    await store.set(loadNotesAtom, PLAYLIST_ID);
    store.set(editTrackNotesAtom, {
      playlistId: PLAYLIST_ID,
      trackId: intro.id,
      update: { note: "First" },
    });
    vi.mocked(createNotes).mockResolvedValue(FILE);

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(createNotes).toHaveBeenCalledWith(
      expect.anything(),
      "/Band/Demos.md",
      "# Demos\n\n## Intro\n<!-- track: id:intro -->\n\nFirst\n"
    );
    expect(store.get(playlistsAtom)[0].data.notes).toEqual({
      id: "id:notes",
      path: "/Band/Demos.md",
    });
  });

  it("links a file found at the default path on the first save", async () => {
    const store = makeStore();
    vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, text: NOTES });
    await store.set(loadNotesAtom, PLAYLIST_ID);
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    vi.mocked(saveNotes).mockResolvedValue({ ...FILE, rev: "r2" });

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(saveNotes).toHaveBeenCalledWith(expect.anything(), "id:notes", "# New\n", "r1");
    expect(createNotes).not.toHaveBeenCalled();
    expect(store.get(playlistsAtom)[0].data.notes).toEqual({
      id: "id:notes",
      path: "/Band/Demos.md",
    });
  });

  it("saves the file's new path when it moved", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    vi.mocked(saveNotes).mockResolvedValue({ ...FILE, path: "/Moved/Demos.md", rev: "r2" });

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(store.get(playlistsAtom)[0].data.notes?.path).toBe("/Moved/Demos.md");
  });

  it("does not save the playlist when the link did not change", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    vi.mocked(saveNotes).mockResolvedValue({ ...FILE, rev: "r2" });

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("keeps the edits and the error when the save fails", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    const error = new TypeError("Failed to fetch");
    vi.mocked(saveNotes).mockRejectedValue(error);

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({
      error,
      isSaving: false,
      savedText: NOTES,
      text: "# New\n",
    });
  });

  describe("when someone else changed the file", () => {
    const editIntro = (store: ReturnType<typeof createStore>, note: string) =>
      store.set(editTrackNotesAtom, {
        playlistId: PLAYLIST_ID,
        trackId: intro.id,
        update: { note },
      });

    // Their version adds a note for the second song
    const THEIRS = `${NOTES}\n## Second Song\n<!-- track: id:second -->\n\nTheir note\n`;

    it("merges the user's edit into their version and saves again", async () => {
      const store = await loadedStore();
      editIntro(store, "My note");
      vi.mocked(saveNotes)
        .mockRejectedValueOnce(conflict())
        .mockResolvedValueOnce({ ...FILE, rev: "r3" });
      vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, rev: "r2", text: THEIRS });

      await store.set(saveNotesAtom, PLAYLIST_ID);

      const [, retry] = vi.mocked(saveNotes).mock.calls;
      expect(retry[1]).toBe("id:notes");
      expect(retry[3]).toBe("r2");
      expect(Object.fromEntries(store.get(trackNotesAtom(PLAYLIST_ID)))).toEqual({
        "id:intro": { lyrics: "", note: "My note" },
        "id:second": { lyrics: "", note: "Their note" },
      });
      expect(getState(store)).toMatchObject({
        conflict: null,
        error: null,
        file: { rev: "r3" },
        isSaving: false,
      });
      expect(hasUnsavedNotes(getState(store))).toBe(false);
      expect(logError).not.toHaveBeenCalled();
    });

    it("keeps their note and the user's text when both changed it", async () => {
      const store = await loadedStore();
      editIntro(store, "My note");
      vi.mocked(saveNotes).mockRejectedValueOnce(conflict());
      vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE,
        ...FILE,
        rev: "r2",
        text: NOTES.replace("Needs more bass.", "Their note"),
      });

      await store.set(saveNotesAtom, PLAYLIST_ID);

      expect(store.get(trackNotesAtom(PLAYLIST_ID)).get(intro.id)?.note).toBe("Their note");
      expect(getState(store)).toMatchObject({
        conflict: {
          items: [{ field: "note", text: "My note", trackId: "id:intro" }],
          kind: "tracks",
        },
        error: null,
        file: { rev: "r2" },
        isSaving: false,
      });
      // Their version is already saved, so nothing is left to save
      expect(saveNotes).toHaveBeenCalledTimes(1);
      expect(hasUnsavedNotes(getState(store))).toBe(false);
    });

    it("keeps their file and the user's text after an edit outside the notes", async () => {
      const store = await loadedStore();
      store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# Renamed\n" });
      vi.mocked(saveNotes).mockRejectedValueOnce(conflict());
      vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, rev: "r2", text: THEIRS });

      await store.set(saveNotesAtom, PLAYLIST_ID);

      expect(getState(store)).toMatchObject({
        conflict: { kind: "file", text: "# Renamed\n" },
        text: THEIRS,
      });
    });

    it("creates the file again when they deleted it", async () => {
      const store = await loadedStore();
      editIntro(store, "My note");
      vi.mocked(saveNotes).mockRejectedValueOnce(conflict());
      vi.mocked(downloadNotes).mockResolvedValue(null);
      vi.mocked(createNotes).mockResolvedValue({ ...FILE, id: "id:new" });

      await store.set(saveNotesAtom, PLAYLIST_ID);

      expect(createNotes).toHaveBeenCalledWith(
        expect.anything(),
        "/Band/Demos.md",
        expect.stringContaining("My note")
      );
      expect(getState(store).file?.id).toBe("id:new");
    });

    it("merges into a file someone created at the default path", async () => {
      const store = makeStore();
      vi.mocked(downloadNotes).mockResolvedValueOnce(null);
      await store.set(loadNotesAtom, PLAYLIST_ID);
      editIntro(store, "My note");
      vi.mocked(createNotes).mockRejectedValueOnce(conflict());
      vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE,
        ...FILE,
        text: "# Demos\n\nStarted in Obsidian\n",
      });
      vi.mocked(saveNotes).mockResolvedValue({ ...FILE, rev: "r2" });

      await store.set(saveNotesAtom, PLAYLIST_ID);

      expect(downloadNotes).toHaveBeenLastCalledWith(expect.anything(), "/Band/Demos.md");
      expect(saveNotes).toHaveBeenCalledWith(
        expect.anything(),
        "id:notes",
        "# Demos\n\nStarted in Obsidian\n\n## Intro\n<!-- track: id:intro -->\n\nMy note\n",
        "r1"
      );
      expect(getState(store).conflict).toBeNull();
    });

    it("stops after three conflicts and keeps the edits", async () => {
      const store = await loadedStore();
      editIntro(store, "My note");
      const error = conflict();
      vi.mocked(saveNotes).mockRejectedValue(error);
      vi.mocked(downloadNotes).mockImplementation(async () => ({
        ...LAST_CHANGE,
        ...FILE,
        rev: `r${vi.mocked(downloadNotes).mock.calls.length + 1}`,
        text: THEIRS,
      }));

      await store.set(saveNotesAtom, PLAYLIST_ID);

      expect(saveNotes).toHaveBeenCalledTimes(3);
      expect(getState(store)).toMatchObject({ error, isSaving: false });
      expect(store.get(trackNotesAtom(PLAYLIST_ID)).get(intro.id)?.note).toBe("My note");
      expect(logError).not.toHaveBeenCalled();
    });

    it("hides the conflict when the user dismisses it", async () => {
      const store = await loadedStore();
      store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# Renamed\n" });
      vi.mocked(saveNotes).mockRejectedValueOnce(conflict());
      vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE, ...FILE, rev: "r2", text: THEIRS });
      await store.set(saveNotesAtom, PLAYLIST_ID);

      store.set(dismissNotesConflictAtom, PLAYLIST_ID);

      expect(getState(store).conflict).toBeNull();
    });
  });

  it("logs a failure that is not a conflict", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# New\n" });
    const error = new TypeError("Failed to fetch");
    vi.mocked(saveNotes).mockRejectedValue(error);

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(logError).toHaveBeenCalledWith(error);
  });

  it("keeps text typed during the save as unsaved", async () => {
    const store = await loadedStore();
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# One\n" });
    vi.mocked(saveNotes).mockImplementation(async () => {
      store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# One two\n" });
      return { ...FILE, rev: "r2" };
    });

    await store.set(saveNotesAtom, PLAYLIST_ID);

    expect(getState(store)).toMatchObject({ savedText: "# One\n", text: "# One two\n" });
    expect(hasUnsavedNotes(getState(store))).toBe(true);
  });

  it("runs saves one at a time, each with the latest revision", async () => {
    const store = await loadedStore();
    let finishFirst = () => {};
    vi.mocked(saveNotes)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = () => resolve({ ...FILE, rev: "r2" });
          })
      )
      .mockResolvedValueOnce({ ...FILE, rev: "r3" });

    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# One\n" });
    const first = store.set(saveNotesAtom, PLAYLIST_ID);
    await vi.waitFor(() => expect(saveNotes).toHaveBeenCalledTimes(1));
    store.set(editNotesTextAtom, { playlistId: PLAYLIST_ID, text: "# Two\n" });
    const next = store.set(saveNotesAtom, PLAYLIST_ID);
    // The second save waits for the first
    await Promise.resolve();
    expect(saveNotes).toHaveBeenCalledTimes(1);

    finishFirst();
    await Promise.all([first, next]);

    expect(vi.mocked(saveNotes).mock.calls.map(([, , text, rev]) => [text, rev])).toEqual([
      ["# One\n", "r1"],
      ["# Two\n", "r2"],
    ]);
    expect(getState(store)).toMatchObject({ file: { rev: "r3" }, savedText: "# Two\n" });
  });
});

describe("notesSettingsAtom", () => {
  it("has defaults before anything is set", () => {
    expect(createStore().get(notesSettingsAtom)).toEqual({
      editorMode: "preview",
      isPanelOpen: true,
      panelWidth: 380,
      trackMode: "note",
    });
  });

  it("keeps a change in the local cache", () => {
    const store = createStore();

    store.set(notesSettingsAtom, { trackMode: "lyrics" });

    expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
    expect(JSON.parse(localStorage.getItem("dt") as string).notesSettings).toEqual({
      trackMode: "lyrics",
    });
  });
});

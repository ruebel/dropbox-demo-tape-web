import { DropboxResponseError, users } from "dropbox";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/services/file";
import { deleteNotes, downloadNotes } from "@/services/notes";
import { downloadPlaylist } from "@/services/playlists";
import { logError } from "@/hooks/useErrorTracking";
import { playlistAtom, playlistsAtom } from "@/state/playlists";
import {
  dismissTrackNoteConflictsAtom,
  editTrackNoteAtom,
  hasUnsavedSeenMarks,
  hasUnsavedTrackNotes,
  markSeenAtom,
  refreshTrackNotesAtom,
  saveTrackNotesAtom,
  trackNotesStateAtom,
  trackTextsAtom,
  unreadChangesAtom,
  unreadFieldsAtom,
} from "@/state/trackNotes";
import { currentUserAtom } from "@/state/users";
import { Playlist, PlaylistData, PlaylistTrack, TrackNotes } from "@/utils/types";

vi.mock("@/services/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/services/notes", () => ({ deleteNotes: vi.fn(), downloadNotes: vi.fn() }));
vi.mock("@/services/playlists", () => ({
  downloadPlaylist: vi.fn(),
  downloadPlaylists: vi.fn(),
  searchPlaylistFiles: vi.fn(),
}));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const ID = "id:demos";
const ME = "dbid:me";
const BAND = "dbid:band";
const NOW = "2026-12-08T12:00:00.000Z";
const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const outro = { id: "id:outro", name: "Outro.mp3" } as PlaylistTrack;

type Store = ReturnType<typeof createStore>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function entry(text: string, updatedBy = BAND, updatedAt = "2026-12-01T10:00:00.000Z") {
  return { text, updatedAt, updatedBy };
}

const INTRO_NOTES: TrackNotes = { note: entry("Needs more bass.") };

function makePlaylist(data: Partial<PlaylistData> = {}, rev = "1"): Playlist {
  return {
    data: {
      artist: "Band",
      title: "Demos",
      trackNotes: { [intro.id]: INTRO_NOTES },
      tracks: [intro, outro],
      ...data,
    },
    meta: { id: ID, path_lower: "/band/demos.mix", rev },
  } as unknown as Playlist;
}

function makeStore(playlist = makePlaylist()) {
  const store = createStore();
  store.set(playlistsAtom, [playlist]);
  store.set(currentUserAtom, { account_id: ME } as users.FullAccount);
  return store;
}

const savedData = (store: Store) => store.get(playlistAtom(ID))?.data as PlaylistData;
const state = (store: Store) => store.get(trackNotesStateAtom(ID));
const texts = (store: Store) => store.get(trackTextsAtom(ID));

function edit(store: Store, text: string, field: "note" | "lyrics" | "chords" = "note") {
  store.set(editTrackNoteAtom, { field, playlistId: ID, text, trackId: intro.id });
}

function conflictError() {
  return new DropboxResponseError(409, {}, { error_summary: "path/conflict/file/.." });
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
  // Each upload makes the next revision
  let rev = 1;
  vi.mocked(uploadFile).mockImplementation(async () => {
    rev++;
    return { id: ID, path_lower: "/band/demos.mix", rev: String(rev) } as never;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("editTrackNoteAtom", () => {
  it("keeps the edit as a draft, with the saved text it started from", () => {
    const store = makeStore();

    edit(store, "Louder.");
    edit(store, "Louder still.");

    expect(state(store).drafts).toEqual({
      "id:intro:note": {
        base: "Needs more bass.",
        field: "note",
        text: "Louder still.",
        trackId: intro.id,
      },
    });
    expect(hasUnsavedTrackNotes(state(store))).toBe(true);
    expect(savedData(store).trackNotes?.[intro.id]).toBe(INTRO_NOTES);
  });

  it("drops the draft when the text goes back to the saved text", () => {
    const store = makeStore();

    edit(store, "Louder.");
    edit(store, "Needs more bass.");

    expect(state(store).drafts).toEqual({});
    expect(hasUnsavedTrackNotes(state(store))).toBe(false);
  });
});

describe("trackTextsAtom", () => {
  it("shows the saved texts with the drafts on top", () => {
    const store = makeStore();

    edit(store, "G  C  D", "chords");

    expect(texts(store).get(intro.id)).toEqual({ chords: "G  C  D", note: "Needs more bass." });
    expect(texts(store).has(outro.id)).toBe(false);
  });

  it("leaves out a text the user emptied, and a track with none left", () => {
    const store = makeStore();

    edit(store, "  ");

    expect(texts(store).has(intro.id)).toBe(false);
  });
});

describe("saveTrackNotesAtom", () => {
  it("saves the drafts with the user and the time, and clears them", async () => {
    const store = makeStore();
    edit(store, "Louder.");
    edit(store, "G  C", "chords");

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).trackNotes?.[intro.id]).toEqual({
      chords: entry("G  C", ME, NOW),
      note: entry("Louder.", ME, NOW),
    });
    expect(state(store)).toMatchObject({ drafts: {}, error: null, isSaving: false });
  });

  it("does nothing without drafts", async () => {
    const store = makeStore();

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("shows a spinner while it saves", async () => {
    const store = makeStore();
    let finishUpload = () => {};
    vi.mocked(uploadFile).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishUpload = () => resolve({ id: ID, path_lower: "/band/demos.mix", rev: "2" } as never);
        })
    );
    edit(store, "Louder.");

    const saving = store.set(saveTrackNotesAtom, ID);

    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalled());
    expect(state(store).isSaving).toBe(true);
    finishUpload();
    await saving;
    expect(state(store).isSaving).toBe(false);
  });

  it("keeps text typed during the save as a draft on the saved text", async () => {
    const store = makeStore();
    let finishUpload = () => {};
    vi.mocked(uploadFile).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishUpload = () => resolve({ id: ID, path_lower: "/band/demos.mix", rev: "2" } as never);
        })
    );
    edit(store, "Louder.");

    const saving = store.set(saveTrackNotesAtom, ID);
    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalled());
    edit(store, "Louder. Much louder.");
    finishUpload();
    await saving;

    expect(state(store).drafts["id:intro:note"]).toMatchObject({
      base: "Louder.",
      text: "Louder. Much louder.",
    });

    // The next save writes it without a conflict with the first one
    await store.set(saveTrackNotesAtom, ID);
    expect(savedData(store).trackNotes?.[intro.id]?.note?.text).toBe("Louder. Much louder.");
    expect(state(store).conflicts).toEqual([]);
  });

  it("keeps their text when someone else changed it, and shows the user's", async () => {
    const store = makeStore();
    edit(store, "Louder.");
    // Their change arrives with a sync before the save
    store.set(playlistsAtom, [
      makePlaylist({ trackNotes: { [intro.id]: { note: entry("More drums.") } } }),
    ]);

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).not.toHaveBeenCalled();
    expect(texts(store).get(intro.id)?.note).toBe("More drums.");
    expect(state(store)).toMatchObject({
      conflicts: [{ field: "note", text: "Louder.", trackId: intro.id }],
      drafts: {},
    });

    store.set(dismissTrackNoteConflictsAtom, ID);
    expect(state(store).conflicts).toEqual([]);
  });

  it("writes onto someone else's newer file after a conflict", async () => {
    const store = makeStore();
    vi.mocked(uploadFile).mockRejectedValueOnce(conflictError());
    vi.mocked(downloadPlaylist).mockResolvedValue(
      makePlaylist(
        {
          title: "Their title",
          trackNotes: { [intro.id]: INTRO_NOTES, [outro.id]: { lyrics: entry("La") } },
        },
        "5"
      )
    );
    edit(store, "Louder.");

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).toHaveBeenCalledTimes(2);
    expect(savedData(store).title).toBe("Their title");
    expect(texts(store).get(intro.id)).toEqual({ note: "Louder." });
    expect(texts(store).get(outro.id)).toEqual({ lyrics: "La" });
  });

  it("keeps the drafts and sets the error when the save fails, without throwing", async () => {
    const store = makeStore();
    const error = new TypeError("Failed to fetch");
    vi.mocked(uploadFile).mockRejectedValueOnce(error);
    edit(store, "Louder.");

    await store.set(saveTrackNotesAtom, ID);

    expect(state(store)).toMatchObject({ error, isSaving: false });
    expect(state(store).drafts["id:intro:note"]?.text).toBe("Louder.");
    expect(logError).toHaveBeenCalledWith(error);

    await store.set(saveTrackNotesAtom, ID);
    expect(state(store)).toMatchObject({ drafts: {}, error: null });
  });

  it("does not save before the user is known", async () => {
    const store = makeStore();
    store.set(currentUserAtom, null);
    edit(store, "Louder.");

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).not.toHaveBeenCalled();
    expect(state(store).error).toBeInstanceOf(Error);
    expect(hasUnsavedTrackNotes(state(store))).toBe(true);
  });
});

describe("read marks", () => {
  // The user saw the intro's note before the band changed it
  const OLD_MARK = { "id:intro:note": "2026-11-01T10:00:00.000Z" };

  function makeReadStore(readBy: PlaylistData["readBy"] = { [ME]: OLD_MARK }) {
    return makeStore(
      makePlaylist({
        readBy,
        trackNotes: {
          [intro.id]: {
            ...INTRO_NOTES,
            chords: entry("My chords", ME),
            lyrics: entry("La", BAND, "2026-11-01T10:00:00.000Z"),
          },
        },
      })
    );
  }

  const unread = (store: Store) => store.get(unreadFieldsAtom(ID));

  function see(store: Store, field: "note" | "lyrics" | "chords") {
    store.set(markSeenAtom, { field, playlistId: ID, trackId: intro.id });
  }

  it("lists the texts someone else changed since the user saw them", () => {
    const store = makeReadStore({
      [ME]: { ...OLD_MARK, "id:intro:lyrics": "2026-11-01T10:00:00.000Z" },
    });

    // Their own chords and the lyrics they saw are not unread
    expect(unread(store)).toEqual(new Map([[intro.id, ["note"]]]));
  });

  it("says who changed each unread text and when", () => {
    const store = makeReadStore({ [ME]: {} });

    expect(store.get(unreadChangesAtom(ID)).get(intro.id)).toEqual([
      { field: "note", updatedAt: "2026-12-01T10:00:00.000Z", updatedBy: BAND },
      { field: "lyrics", updatedAt: "2026-11-01T10:00:00.000Z", updatedBy: BAND },
    ]);

    see(store, "note");

    expect(store.get(unreadChangesAtom(ID)).get(intro.id)).toEqual([
      { field: "lyrics", updatedAt: "2026-11-01T10:00:00.000Z", updatedBy: BAND },
    ]);
  });

  it("lists nothing for a user who has no record yet, or before the user is known", () => {
    expect(unread(makeReadStore({})).size).toBe(0);

    const store = makeReadStore();
    store.set(currentUserAtom, null);
    expect(unread(store).size).toBe(0);
  });

  it("counts a text as seen at once, and keeps the mark to save", () => {
    const store = makeReadStore();

    see(store, "note");

    expect(unread(store).get(intro.id)).toEqual(["lyrics"]);
    expect(state(store).seen).toEqual({ "id:intro:note": "2026-12-01T10:00:00.000Z" });
    expect(hasUnsavedSeenMarks(state(store))).toBe(true);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("keeps no mark for a text that is not unread", () => {
    const store = makeReadStore();

    see(store, "chords");

    expect(state(store).seen).toEqual({});
  });

  it("saves the marks without a spinner, and clears them", async () => {
    const store = makeReadStore();
    let finishUpload = () => {};
    vi.mocked(uploadFile).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishUpload = () => resolve({ id: ID, path_lower: "/band/demos.mix", rev: "2" } as never);
        })
    );
    see(store, "note");

    const saving = store.set(saveTrackNotesAtom, ID);
    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalled());
    expect(state(store).isSaving).toBe(false);
    finishUpload();
    await saving;

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).readBy?.[ME]).toMatchObject({
      "id:intro:note": "2026-12-01T10:00:00.000Z",
    });
    expect(state(store).seen).toEqual({});
    expect(unread(store).get(intro.id)).toEqual(["lyrics"]);
  });

  it("saves the marks with the edits in one upload", async () => {
    const store = makeReadStore();
    see(store, "note");
    edit(store, "Louder.", "lyrics");

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).readBy?.[ME]?.["id:intro:note"]).toBe("2026-12-01T10:00:00.000Z");
    expect(savedData(store).trackNotes?.[intro.id]?.lyrics?.text).toBe("Louder.");
  });

  it("keeps the marks and shows no error when a save of only marks fails", async () => {
    const store = makeReadStore();
    vi.mocked(uploadFile).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    see(store, "note");

    await store.set(saveTrackNotesAtom, ID);

    expect(state(store)).toMatchObject({ error: null, isSaving: false });
    expect(hasUnsavedSeenMarks(state(store))).toBe(true);
  });

  it("drops a mark for a text that changed again before the save", async () => {
    const store = makeReadStore();
    see(store, "note");
    // A newer note arrives with a sync
    store.set(playlistsAtom, [
      makePlaylist({
        readBy: { [ME]: OLD_MARK },
        trackNotes: { [intro.id]: { note: entry("Newer", BAND, "2026-12-05T10:00:00.000Z") } },
      }),
    ]);

    expect(unread(store).get(intro.id)).toEqual(["note"]);

    await store.set(saveTrackNotesAtom, ID);

    expect(uploadFile).not.toHaveBeenCalled();
    expect(unread(store).get(intro.id)).toEqual(["note"]);
  });

  it("records every text as seen on the user's first refresh", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist());

    await store.set(refreshTrackNotesAtom, ID);

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).readBy).toEqual({
      [ME]: { "id:intro:note": "2026-12-01T10:00:00.000Z" },
    });
  });

  it("saves nothing on a refresh when the user has a record", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({ readBy: { [ME]: {} } }));

    await store.set(refreshTrackNotesAtom, ID);

    expect(uploadFile).not.toHaveBeenCalled();
  });
});

describe("refreshTrackNotesAtom", () => {
  const LINK = { id: "id:md", path: "/Band/Demos.md" };
  const MD = "# Demos\n\n## Intro\n<!-- track: id:intro -->\n\nOld note.\n\n## Outro\n\n### Lyrics\n\nLa la\n";

  function mdFile(modifiedBy: string | undefined) {
    return {
      ...LINK,
      modifiedAt: "2026-11-20T09:00:00Z",
      modifiedBy,
      rev: "r1",
      text: MD,
    };
  }

  it("downloads the playlist again and shows someone else's notes", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(
      makePlaylist({ trackNotes: { [intro.id]: { note: entry("New from the band") } } }, "4")
    );

    await store.set(refreshTrackNotesAtom, ID);

    expect(downloadPlaylist).toHaveBeenCalledWith(expect.anything(), ID);
    expect(texts(store).get(intro.id)?.note).toBe("New from the band");
    expect(downloadNotes).not.toHaveBeenCalled();
    expect(state(store).isRefreshing).toBe(false);
  });

  it("keeps the drafts through a refresh", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({}, "4"));
    edit(store, "Louder.");

    await store.set(refreshTrackNotesAtom, ID);

    expect(texts(store).get(intro.id)?.note).toBe("Louder.");
  });

  it("moves a linked notes file into the playlist, then deletes the file", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({ notes: LINK, trackNotes: undefined }));
    vi.mocked(downloadNotes).mockResolvedValue(mdFile(BAND));

    await store.set(refreshTrackNotesAtom, ID);

    expect(downloadNotes).toHaveBeenCalledWith(expect.anything(), LINK.id);
    expect(savedData(store)).not.toHaveProperty("notes");
    expect(savedData(store).trackNotes).toEqual({
      [intro.id]: { note: entry("Old note.", BAND, "2026-11-20T09:00:00Z") },
      [outro.id]: { lyrics: entry("La la", BAND, "2026-11-20T09:00:00Z") },
    });
    expect(deleteNotes).toHaveBeenCalledWith(expect.anything(), LINK.id);
    expect(vi.mocked(deleteNotes).mock.invocationCallOrder[0]).toBeGreaterThan(
      vi.mocked(uploadFile).mock.invocationCallOrder[0]
    );
  });

  it("names the current user when Dropbox does not say who changed the file", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({ notes: LINK, trackNotes: undefined }));
    vi.mocked(downloadNotes).mockResolvedValue(mdFile(undefined));

    await store.set(refreshTrackNotesAtom, ID);

    expect(savedData(store).trackNotes?.[intro.id]?.note?.updatedBy).toBe(ME);
  });

  it("drops a link to a file that is gone", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({ notes: LINK }));
    vi.mocked(downloadNotes).mockResolvedValue(null);

    await store.set(refreshTrackNotesAtom, ID);

    expect(savedData(store)).not.toHaveProperty("notes");
    expect(savedData(store).trackNotes?.[intro.id]).toEqual(INTRO_NOTES);
    expect(deleteNotes).not.toHaveBeenCalled();
  });

  it("keeps the notes file when the playlist could not be saved", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue(makePlaylist({ notes: LINK }));
    vi.mocked(downloadNotes).mockResolvedValue(mdFile(BAND));
    vi.mocked(uploadFile).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await store.set(refreshTrackNotesAtom, ID);

    expect(deleteNotes).not.toHaveBeenCalled();
    expect(savedData(store).notes).toEqual(LINK);
    expect(logError).toHaveBeenCalled();
  });

  it("keeps the cached playlist and does not throw when the download fails", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockRejectedValue(new TypeError("Failed to fetch"));

    await store.set(refreshTrackNotesAtom, ID);

    expect(texts(store).get(intro.id)?.note).toBe("Needs more bass.");
    expect(logError).toHaveBeenCalled();
    expect(state(store).isRefreshing).toBe(false);
  });

  it("does not start a second refresh while one runs", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockImplementation(async () => {
      await sleep(10);
      return makePlaylist({}, "4");
    });

    const first = store.set(refreshTrackNotesAtom, ID);
    const second = store.set(refreshTrackNotesAtom, ID);
    expect(state(store).isRefreshing).toBe(true);
    await Promise.all([first, second]);

    expect(downloadPlaylist).toHaveBeenCalledTimes(1);
  });
});

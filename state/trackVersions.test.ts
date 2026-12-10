import { users } from "dropbox";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/services/file";
import { getTracksMetadata } from "@/services/track";
import { logError } from "@/hooks/useErrorTracking";
import { playlistAtom, playlistsAtom } from "@/state/playlists";
import {
  refreshTrackVersionsAtom,
  saveTrackLoadAtom,
  unheardTracksAtom,
} from "@/state/trackVersions";
import { currentUserAtom } from "@/state/users";
import { transformFile } from "@/utils/file";
import { FileMeta, Playlist, PlaylistData, PlaylistTrack } from "@/utils/types";

vi.mock("@/services/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/services/track", () => ({ getTracksMetadata: vi.fn() }));
vi.mock("@/services/playlists", () => ({
  downloadPlaylist: vi.fn(),
  downloadPlaylists: vi.fn(),
  searchPlaylistFiles: vi.fn(),
}));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const ID = "id:demos";
const ME = "dbid:me";
const BAND = "dbid:band";

type Store = ReturnType<typeof createStore>;

function makeMeta(id: string, rev: string): FileMeta {
  return {
    ".tag": "file",
    id,
    name: `${id}.mp3`,
    path_display: `/Demos/${id}.mp3`,
    path_lower: `/demos/${id}.mp3`,
    rev,
    server_modified: "2026-12-01T10:00:00Z",
    sharing_info: { modified_by: BAND, parent_shared_folder_id: "1", read_only: false },
  } as FileMeta;
}

function makeTrack(id: string, rev: string): PlaylistTrack {
  return transformFile(makeMeta(id, rev));
}

const intro = makeTrack("id:intro", "1");
const outro = makeTrack("id:outro", "1");

function makePlaylist(data: Partial<PlaylistData> = {}): Playlist {
  return {
    data: { artist: "Band", title: "Demos", tracks: [intro, outro], ...data },
    meta: { id: ID, path_lower: "/band/demos.mix", rev: "1" },
  } as unknown as Playlist;
}

function makeStore(playlist = makePlaylist()) {
  const store = createStore();
  store.set(playlistsAtom, [playlist]);
  store.set(currentUserAtom, { account_id: ME } as users.FullAccount);
  return store;
}

const savedData = (store: Store) => store.get(playlistAtom(ID))?.data as PlaylistData;

beforeEach(() => {
  localStorage.clear();
  // Each upload makes the next revision
  let rev = 1;
  vi.mocked(uploadFile).mockImplementation(async () => {
    rev++;
    return { id: ID, path_lower: "/band/demos.mix", rev: String(rev) } as never;
  });
  vi.mocked(getTracksMetadata).mockResolvedValue(new Map());
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("unheardTracksAtom", () => {
  it("lists the tracks that are new or updated for the user", () => {
    const store = makeStore(makePlaylist({ heardBy: { [ME]: { [intro.id]: "0" } } }));

    expect(store.get(unheardTracksAtom(ID))).toEqual(
      new Map([
        [intro.id, "updated"],
        [outro.id, "new"],
      ])
    );
  });

  it("is empty before the user is known", () => {
    const store = makeStore(makePlaylist({ heardBy: { [ME]: {} } }));
    store.set(currentUserAtom, null);

    expect(store.get(unheardTracksAtom(ID)).size).toBe(0);
  });
});

describe("refreshTrackVersionsAtom", () => {
  it("saves new versions and the user's first record in one save", async () => {
    vi.mocked(getTracksMetadata).mockResolvedValue(
      new Map([[intro.id, makeMeta(intro.id, "2")]])
    );
    const store = makeStore();

    await store.set(refreshTrackVersionsAtom, ID);

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).tracks[0].rev).toBe("2");
    expect(savedData(store).heardBy).toEqual({ [ME]: { [intro.id]: "2", [outro.id]: "1" } });
  });

  it("saves a new version for a user with a record, which then shows as updated", async () => {
    vi.mocked(getTracksMetadata).mockResolvedValue(
      new Map([[intro.id, makeMeta(intro.id, "2")]])
    );
    const store = makeStore(
      makePlaylist({ heardBy: { [ME]: { [intro.id]: "1", [outro.id]: "1" } } })
    );

    await store.set(refreshTrackVersionsAtom, ID);

    expect(savedData(store).tracks[0].rev).toBe("2");
    expect(store.get(unheardTracksAtom(ID))).toEqual(new Map([[intro.id, "updated"]]));
  });

  it("saves nothing when no file changed and the user has a record", async () => {
    const store = makeStore(makePlaylist({ heardBy: { [ME]: {} } }));

    await store.set(refreshTrackVersionsAtom, ID);

    expect(getTracksMetadata).toHaveBeenCalledTimes(1);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("leaves a folder playlist's files to its sync", async () => {
    const folder = { id: "id:folder", path: "/Demos", sort: "name" as const };
    const store = makeStore(makePlaylist({ folder }));

    await store.set(refreshTrackVersionsAtom, ID);

    expect(getTracksMetadata).not.toHaveBeenCalled();
    expect(savedData(store).heardBy).toEqual({ [ME]: { [intro.id]: "1", [outro.id]: "1" } });
  });

  it("still saves the user's first record when the metadata fails to load", async () => {
    const error = new TypeError("Failed to fetch");
    vi.mocked(getTracksMetadata).mockRejectedValue(error);
    const store = makeStore();

    await store.set(refreshTrackVersionsAtom, ID);

    expect(logError).toHaveBeenCalledWith(error);
    expect(savedData(store).heardBy?.[ME]).toEqual({ [intro.id]: "1", [outro.id]: "1" });
  });

  it("does not start a refresh that is already running", async () => {
    const store = makeStore();

    await Promise.all([
      store.set(refreshTrackVersionsAtom, ID),
      store.set(refreshTrackVersionsAtom, ID),
    ]);

    expect(getTracksMetadata).toHaveBeenCalledTimes(1);
  });
});

describe("saveTrackLoadAtom", () => {
  const heardAll = { [ME]: { [intro.id]: "1", [outro.id]: "1" } };

  it("saves a new version and that the user heard it, in one save", async () => {
    const store = makeStore(makePlaylist({ heardBy: { [ME]: { [outro.id]: "1" } } }));

    await store.set(saveTrackLoadAtom, {
      meta: makeMeta(intro.id, "2"),
      playlistId: ID,
      trackId: intro.id,
    });

    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(savedData(store).tracks[0].rev).toBe("2");
    expect(savedData(store).heardBy?.[ME]).toEqual({ [intro.id]: "2", [outro.id]: "1" });
    expect(store.get(unheardTracksAtom(ID)).size).toBe(0);
  });

  it("saves that the user heard a track whose file did not change", async () => {
    const store = makeStore(makePlaylist({ heardBy: { [ME]: { [outro.id]: "1" } } }));

    await store.set(saveTrackLoadAtom, {
      meta: makeMeta(intro.id, "1"),
      playlistId: ID,
      trackId: intro.id,
    });

    expect(savedData(store).heardBy).toEqual(heardAll);
  });

  it("saves nothing when the file did not change and the user heard it", async () => {
    const store = makeStore(makePlaylist({ heardBy: heardAll }));

    await store.set(saveTrackLoadAtom, {
      meta: makeMeta(intro.id, "1"),
      playlistId: ID,
      trackId: intro.id,
    });

    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("moves the marks and notes to the file's id when the track's id changed", async () => {
    const note = { text: "Louder.", updatedAt: "t1", updatedBy: BAND };
    const store = makeStore(
      makePlaylist({
        heardBy: heardAll,
        readBy: { [ME]: { [`${intro.id}:note`]: "t1" } },
        trackNotes: { [intro.id]: { note } },
      })
    );

    await store.set(saveTrackLoadAtom, {
      meta: makeMeta("id:new", "1"),
      playlistId: ID,
      trackId: intro.id,
    });

    expect(savedData(store).tracks[0].id).toBe("id:new");
    expect(savedData(store).heardBy?.[ME]).toEqual({ "id:new": "1", [outro.id]: "1" });
    expect(savedData(store).trackNotes).toEqual({ "id:new": { note } });
    expect(savedData(store).readBy).toEqual({ [ME]: { "id:new:note": "t1" } });
  });

  it("logs a failed save instead of throwing", async () => {
    const error = new TypeError("Failed to fetch");
    vi.mocked(uploadFile).mockRejectedValue(error);
    const store = makeStore();

    await store.set(saveTrackLoadAtom, {
      meta: makeMeta(intro.id, "2"),
      playlistId: ID,
      trackId: intro.id,
    });

    expect(logError).toHaveBeenCalledWith(error);
  });
});

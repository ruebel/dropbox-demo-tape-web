import { DropboxResponseError, users } from "dropbox";
import { createStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getFolderMembers } from "@/services/sharing";
import { logError } from "@/hooks/useErrorTracking";
import { loadFolderMembersAtom, playlistPeopleAtom } from "@/state/people";
import { playlistsAtom } from "@/state/playlists";
import { usersAtom } from "@/state/users";
import { Playlist } from "@/utils/types";

vi.mock("@/services/sharing", () => ({ getFolderMembers: vi.fn() }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const ID = "id:demos";
const FOLDER = "123";

function makeStore() {
  const store = createStore();
  const playlist = {
    data: {
      artist: "Band",
      readBy: { "dbid:reader": {} },
      title: "Demos",
      tracks: [],
    },
    meta: {
      id: ID,
      sharing_info: { modified_by: "dbid:alex", parent_shared_folder_id: FOLDER, read_only: false },
    },
  } as unknown as Playlist;
  store.set(playlistsAtom, [playlist]);
  store.set(usersAtom, {
    "dbid:alex": { account_id: "dbid:alex", name: { display_name: "Alex" } } as users.BasicAccount,
  });
  return store;
}

function missingScopeError() {
  return new DropboxResponseError(401, {}, { error_summary: "missing_scope/.." });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("playlistPeopleAtom", () => {
  it("lists the people who worked on the playlist whose names are known", () => {
    expect(makeStore().get(playlistPeopleAtom(ID))).toEqual([
      { accountId: "dbid:alex", name: "Alex" },
    ]);
  });

  it("adds the shared folder's members once they load", async () => {
    vi.mocked(getFolderMembers).mockResolvedValue([{ accountId: "dbid:sam", name: "Sam Lee" }]);
    const store = makeStore();

    await store.set(loadFolderMembersAtom, FOLDER);

    expect(getFolderMembers).toHaveBeenCalledWith(expect.anything(), FOLDER);
    expect(store.get(playlistPeopleAtom(ID))).toEqual([
      { accountId: "dbid:alex", name: "Alex" },
      { accountId: "dbid:sam", name: "Sam Lee" },
    ]);
  });
});

describe("loadFolderMembersAtom", () => {
  it("asks for a folder's members once, even after a failure", async () => {
    vi.mocked(getFolderMembers).mockRejectedValue(missingScopeError());
    const store = makeStore();

    await store.set(loadFolderMembersAtom, FOLDER);
    await store.set(loadFolderMembersAtom, FOLDER);

    expect(getFolderMembers).toHaveBeenCalledTimes(1);
    expect(store.get(playlistPeopleAtom(ID))).toEqual([
      { accountId: "dbid:alex", name: "Alex" },
    ]);
  });

  it("logs a failure, except a missing scope", async () => {
    vi.mocked(getFolderMembers).mockRejectedValueOnce(missingScopeError());
    vi.mocked(getFolderMembers).mockRejectedValueOnce(new Error("Network down"));
    const store = makeStore();

    await store.set(loadFolderMembersAtom, FOLDER);
    expect(logError).not.toHaveBeenCalled();

    await store.set(loadFolderMembersAtom, "456");
    expect(logError).toHaveBeenCalledWith(new Error("Network down"));
  });
});

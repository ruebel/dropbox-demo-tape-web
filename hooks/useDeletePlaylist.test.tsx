import { act, cleanup, renderHook } from "@testing-library/react";
import { Dropbox } from "dropbox";
import { createStore, Provider } from "jotai";
import { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteNotes } from "@/api/notes";
import { useDeletePlaylist } from "@/hooks/useDeletePlaylist";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistsAtom } from "@/state/playlists";
import { Playlist } from "@/utils/types";

vi.mock("@/api/notes", () => ({ deleteNotes: vi.fn() }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const filesDelete = vi.fn();
const dbx = { filesDelete } as unknown as Dropbox;

function makePlaylist(id: string, notes?: Playlist["data"]["notes"]) {
  return {
    data: { artist: "Band", notes, title: id, tracks: [] },
    meta: { id, path_lower: `/demos/${id}.mix` },
  } as unknown as Playlist;
}

function renderDelete(playlists: Playlist[]) {
  const store = createStore();
  store.set(dbxAtom, dbx);
  store.set(playlistsAtom, playlists);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const { result } = renderHook(() => useDeletePlaylist(), { wrapper });
  return { result, store };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  filesDelete.mockResolvedValue({ result: {} });
  vi.mocked(deleteNotes).mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe("useDeletePlaylist", () => {
  it("deletes the playlist file and its linked notes file", async () => {
    const playlist = makePlaylist("id:a", { id: "id:notes", path: "/Demos/a.md" });
    const { result, store } = renderDelete([playlist, makePlaylist("id:b")]);

    await act(() => result.current.onDeletePlaylist(playlist));

    expect(filesDelete).toHaveBeenCalledWith({ path: "/demos/id:a.mix" });
    expect(deleteNotes).toHaveBeenCalledWith(dbx, "id:notes");
    expect(store.get(playlistsAtom).map((p) => p.meta.id)).toEqual(["id:b"]);
  });

  it("leaves notes files alone for a playlist without a linked one", async () => {
    const playlist = makePlaylist("id:a");
    const { result } = renderDelete([playlist]);

    await act(() => result.current.onDeletePlaylist(playlist));

    expect(deleteNotes).not.toHaveBeenCalled();
  });

  it("still removes the playlist when its notes file could not be deleted", async () => {
    const playlist = makePlaylist("id:a", { id: "id:notes", path: "/Demos/a.md" });
    const error = new TypeError("Failed to fetch");
    vi.mocked(deleteNotes).mockRejectedValue(error);
    const { result, store } = renderDelete([playlist]);

    await act(() => result.current.onDeletePlaylist(playlist));

    expect(logError).toHaveBeenCalledWith(error);
    expect(store.get(playlistsAtom)).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it("keeps the notes file when the playlist could not be deleted", async () => {
    const playlist = makePlaylist("id:a", { id: "id:notes", path: "/Demos/a.md" });
    filesDelete.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderDelete([playlist]);

    await expect(act(() => result.current.onDeletePlaylist(playlist))).rejects.toThrow(
      "Failed to fetch"
    );

    expect(deleteNotes).not.toHaveBeenCalled();
  });
});

import { act, cleanup, renderHook } from "@testing-library/react";
import { Dropbox, DropboxResponseError } from "dropbox";
import { createStore, Provider } from "jotai";
import { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteNotes } from "@/services/notes";
import { useDeletePlaylist } from "@/hooks/useDeletePlaylist";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistsAtom } from "@/state/playlists";
import { Playlist } from "@/utils/types";

vi.mock("@/services/notes", () => ({ deleteNotes: vi.fn() }));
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

  it("reports that the delete worked", async () => {
    const playlist = makePlaylist("id:a");
    const { result } = renderDelete([playlist]);

    let deleted: boolean | undefined;
    await act(async () => {
      deleted = await result.current.onDeletePlaylist(playlist);
    });

    expect(deleted).toBe(true);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  describe("when the playlist file could not be deleted", () => {
    async function failDelete(error: unknown) {
      const playlist = makePlaylist("id:a", { id: "id:notes", path: "/Demos/a.md" });
      filesDelete.mockRejectedValue(error);
      const rendered = renderDelete([playlist]);

      let deleted: boolean | undefined;
      await act(async () => {
        deleted = await rendered.result.current.onDeletePlaylist(playlist);
      });
      return { ...rendered, deleted };
    }

    it("keeps the playlist and its notes file, and stops loading", async () => {
      const error = new TypeError("Failed to fetch");
      const { deleted, result, store } = await failDelete(error);

      expect(deleted).toBe(false);
      expect(result.current.isLoading).toBe(false);
      expect(store.get(playlistsAtom).map((p) => p.meta.id)).toEqual(["id:a"]);
      expect(deleteNotes).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledWith(error);
    });

    it("asks the user to check their connection when the request failed", async () => {
      const { result } = await failDelete(new TypeError("Failed to fetch"));

      expect(result.current.errorMessage).toBe(
        "Couldn't delete this playlist. Check your connection and try again."
      );
    });

    it("says Dropbox would not delete it for any other error", async () => {
      const { result } = await failDelete(
        new DropboxResponseError(409, {}, { error_summary: "path_write/no_write_permission/.." })
      );

      expect(result.current.errorMessage).toBe("Dropbox couldn't delete this playlist.");
    });

    it("clears the message when the next delete starts", async () => {
      const { result } = await failDelete(new TypeError("Failed to fetch"));
      filesDelete.mockResolvedValue({ result: {} });

      await act(() => result.current.onDeletePlaylist(makePlaylist("id:a")));

      expect(result.current.errorMessage).toBeNull();
    });
  });

  it("removes a playlist that was already deleted somewhere else", async () => {
    const playlist = makePlaylist("id:a", { id: "id:notes", path: "/Demos/a.md" });
    filesDelete.mockRejectedValue(
      new DropboxResponseError(409, {}, { error_summary: "path_lookup/not_found/.." })
    );
    const { result, store } = renderDelete([playlist]);

    let deleted: boolean | undefined;
    await act(async () => {
      deleted = await result.current.onDeletePlaylist(playlist);
    });

    expect(deleted).toBe(true);
    expect(store.get(playlistsAtom)).toEqual([]);
    expect(deleteNotes).toHaveBeenCalledWith(dbx, "id:notes");
    expect(logError).not.toHaveBeenCalled();
  });
});

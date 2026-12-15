import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { users } from "dropbox";
import { createStore, Provider } from "jotai";
import { StrictMode, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadPlaylists, searchPlaylistFiles } from "@/services/playlists";
import { Playlists } from "@/components/Playlists/Playlists";
import { useCacheSync } from "@/hooks/useCacheSync";
import { getUsers } from "@/services/user";
import { isAuthenticatedAtom } from "@/state/dropbox";
import { currentUserAtom } from "@/state/users";
import { transformFile } from "@/utils/file";
import { FileMeta, Playlist, PlaylistTrack } from "@/utils/types";

vi.mock("@/services/playlists", () => ({
  downloadPlaylists: vi.fn(),
  searchPlaylistFiles: vi.fn(),
}));
vi.mock("@/services/user", () => ({ getUsers: vi.fn().mockResolvedValue([]) }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const ERROR_HEADING = "Couldn't load your playlists";

function makeFile(id: string) {
  return {
    ".tag": "file",
    id,
    name: `${id}.mix`,
    path_display: `/Demos/${id}.mix`,
    path_lower: `/demos/${id}.mix`,
    rev: "1",
    server_modified: "2026-10-01T12:00:00Z",
  } as FileMeta;
}

function makePlaylist(file: FileMeta) {
  return {
    data: { artist: "Artist", title: `Playlist ${file.id}`, tracks: [] },
    meta: transformFile(file),
  } as unknown as Playlist;
}

// Mounts the cache sync effect, the way Header does
function CacheSync() {
  useCacheSync();
  return null;
}

function renderPlaylists(setUp?: (store: ReturnType<typeof createStore>) => void) {
  const store = createStore();
  store.set(isAuthenticatedAtom, true);
  setUp?.(store);
  render(
    <StrictMode>
      <Provider store={store}>
        <Suspense fallback={null}>
          <CacheSync />
        </Suspense>
        <Playlists />
      </Provider>
    </StrictMode>
  );
}

describe("Playlists", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getUsers).mockResolvedValue([]);
    vi.mocked(searchPlaylistFiles).mockResolvedValue([
      makeFile("a"),
      makeFile("b"),
    ]);
    vi.mocked(downloadPlaylists).mockImplementation(async (_dbx, files) =>
      files.map(makePlaylist)
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("shows an error when the search fails and nothing is cached", async () => {
    vi.mocked(searchPlaylistFiles).mockRejectedValue(new Error("Failed to fetch"));

    renderPlaylists();

    expect((await screen.findByRole("alert")).textContent).toContain(ERROR_HEADING);
    expect(screen.queryByText("No playlists found")).toBeNull();
  });

  it("loads the playlists when the user tries again", async () => {
    vi.mocked(searchPlaylistFiles).mockRejectedValueOnce(
      new Error("Failed to fetch")
    );

    renderPlaylists();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Playlist a")).toBeTruthy();
    expect(screen.getByText("Playlist b")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error when the downloads fail and nothing is cached", async () => {
    vi.mocked(downloadPlaylists).mockRejectedValue(new Error("Failed to fetch"));

    renderPlaylists();

    expect((await screen.findByRole("alert")).textContent).toContain(ERROR_HEADING);
  });

  it("shows the empty state when no playlists are found", async () => {
    vi.mocked(searchPlaylistFiles).mockResolvedValue([]);

    renderPlaylists();

    expect(await screen.findByText("No playlists found")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps showing cached playlists when the search fails", async () => {
    localStorage.setItem(
      "dt",
      JSON.stringify({ playlists: [makePlaylist(makeFile("a"))] })
    );
    vi.mocked(searchPlaylistFiles).mockRejectedValue(new Error("Failed to fetch"));

    renderPlaylists();

    expect(await screen.findByText("Playlist a")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("marks only the playlists that sync with a folder", async () => {
    vi.mocked(downloadPlaylists).mockImplementation(async (_dbx, files) =>
      files.map((file) => {
        const playlist = makePlaylist(file);
        if (file.id === "a") {
          playlist.data.folder = { id: "id:band", path: "/Band", sort: "name" };
        }
        return playlist;
      })
    );
    renderPlaylists();

    await screen.findByText("Playlist b");

    const icons = screen.getAllByRole("img", { name: "Folder playlist" });
    expect(icons).toHaveLength(1);
    expect(icons[0]).toBe(
      screen.getByRole("img", { description: "Synced with /Band" })
    );
    const link = screen.getByRole("link", { name: /Playlist a/ });
    expect(link.contains(icons[0])).toBe(true);
  });

  it("shows the avatar of who last changed a playlist and the day of the change", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    vi.mocked(searchPlaylistFiles).mockResolvedValue([
      {
        ...makeFile("a"),
        sharing_info: { modified_by: "dbid:sam", parent_shared_folder_id: "1", read_only: false },
      } as FileMeta,
      makeFile("b"),
    ]);
    vi.mocked(getUsers).mockResolvedValue([
      {
        account_id: "dbid:sam",
        name: { abbreviated_name: "SL", display_name: "Sam Lee" },
      } as users.BasicAccount,
    ]);
    renderPlaylists();

    // Read by screen readers as part of each link
    expect(
      await screen.findByRole("link", { name: /Playlist a.*Updated by Sam Lee on Oct 1/ })
    ).toBeTruthy();
    expect(screen.getByText("SL")).toBeTruthy();
    // No one is known for "b", so it shows only the day
    expect(screen.getByRole("link", { name: /Playlist b.*Updated on Oct 1/ })).toBeTruthy();
  });

  it("marks the playlists with a track or a note that changed since the user saw it", async () => {
    vi.mocked(downloadPlaylists).mockImplementation(async (_dbx, files) =>
      files.map((file) => {
        const playlist = makePlaylist(file);
        const song = { id: "id:song", modifiedBy: "dbid:band", rev: "2" } as PlaylistTrack;
        playlist.data.tracks = [song];
        // In "a", someone else uploaded a new version since the user played it
        playlist.data.heardBy = { "dbid:me": { [song.id]: file.id === "a" ? "1" : "2" } };
        return playlist;
      })
    );
    renderPlaylists((store) =>
      store.set(currentUserAtom, { account_id: "dbid:me" } as users.FullAccount)
    );

    expect(
      await screen.findByRole("heading", { name: "Playlist a, new tracks or notes" })
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Playlist b" })).toBeTruthy();
  });
});

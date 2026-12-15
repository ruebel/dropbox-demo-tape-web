import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { users } from "dropbox";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/services/file";
import { findFilesByName } from "@/services/track";
import { ReplaceTrack } from "@/components/ReplaceTrack/ReplaceTrack";
import { playlistsAtom } from "@/state/playlists";
import { currentUserAtom } from "@/state/users";
import { transformFile } from "@/utils/file";
import { FileMeta, Playlist, PlaylistData, PlaylistTrack } from "@/utils/types";

vi.mock("@/services/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/services/track", () => ({ findFilesByName: vi.fn() }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const SHARED_FOLDER = "12889118";

function file(path: string, sharedFolder = ""): FileMeta {
  return {
    ".tag": "file",
    id: `id:${path}`,
    name: path.split("/").pop() as string,
    path_display: path,
    path_lower: path.toLowerCase(),
    rev: "1",
    server_modified: "2026-11-01T12:00:00Z",
    ...(sharedFolder && {
      sharing_info: { parent_shared_folder_id: sharedFolder, read_only: false },
    }),
  } as FileMeta;
}

const playlistFile = file("/Band/Stuck In Heaven.mix", SHARED_FOLDER);

function makeTrack(path: string): PlaylistTrack {
  return transformFile(file(path, SHARED_FOLDER));
}

const missing: PlaylistTrack = {
  ...makeTrack("/Band/old/Love So Big.mp3"),
  duration: 168,
  error: "This file was moved or deleted in Dropbox",
  errorCode: "not_found",
};
const other = makeTrack("/Band/Ideas.mp3");

function renderReplaceTrack(accountId?: string, data: Partial<PlaylistData> = {}) {
  const playlist = {
    data: { artist: "Hunted Horse", title: "Stuck In Heaven", tracks: [other, missing], ...data },
    meta: transformFile(playlistFile),
  } as Playlist;
  const store = createStore();
  store.set(playlistsAtom, [playlist]);
  if (accountId) store.set(currentUserAtom, { account_id: accountId } as users.FullAccount);

  render(
    <Provider store={store}>
      <ReplaceTrack playlist={playlist} track={missing} />
    </Provider>
  );
}

function lastUploadedTracks() {
  const calls = vi.mocked(uploadFile).mock.calls;
  return calls[calls.length - 1][1].tracks as PlaylistTrack[];
}

describe("ReplaceTrack", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(uploadFile).mockResolvedValue(playlistFile);
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.clearAllMocks();
  });

  it("searches only when asked, with the playlist's shared folder", async () => {
    vi.mocked(findFilesByName).mockResolvedValue([]);
    renderReplaceTrack();
    expect(findFilesByName).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "This file was moved or deleted in Dropbox"
    );

    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    await screen.findByText("No matching file found in Dropbox");
    expect(findFilesByName).toHaveBeenCalledWith(
      expect.anything(),
      "Love So Big.mp3",
      SHARED_FOLDER
    );
    expect(screen.getByRole("button", { name: "Remove track" })).toBeTruthy();
  });

  it("lists matches and labels files outside the shared folder", async () => {
    vi.mocked(findFilesByName).mockResolvedValue([
      file("/Band/new/Love So Big.mp3", SHARED_FOLDER),
      file("/Private/Love So Big.mp3"),
    ]);
    renderReplaceTrack();

    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    await screen.findByText("/Band/new");
    expect(screen.getByText("/Private")).toBeTruthy();
    expect(screen.getAllByText(/Only you can access this file/)).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Use this file" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Remove track" })).toBeTruthy();
  });

  it("shows the day each match was last changed", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    vi.mocked(findFilesByName).mockResolvedValue([
      file("/Band/new/Love So Big.mp3", SHARED_FOLDER),
      { ...file("/Band/2025/Love So Big.mp3", SHARED_FOLDER), server_modified: "2025-03-02T12:00:00Z" },
    ]);
    renderReplaceTrack();

    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    expect(await screen.findByText("Updated Nov 1")).toBeTruthy();
    // A day in an earlier year has the year
    expect(screen.getByText("Updated Mar 2, 2025")).toBeTruthy();
  });

  it("replaces the track in place with a fresh entry", async () => {
    vi.mocked(findFilesByName).mockResolvedValue([
      file("/Band/new/Love So Big.mp3", SHARED_FOLDER),
    ]);
    renderReplaceTrack();
    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    fireEvent.click(await screen.findByRole("button", { name: "Use this file" }));

    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    const [first, second] = lastUploadedTracks();
    expect(first.id).toBe(other.id);
    expect(second.path_lower).toBe("/band/new/love so big.mp3");
    expect(second.error).toBeUndefined();
    expect(second.errorCode).toBeUndefined();
    expect(second.duration).toBeUndefined();
  });

  it("marks the new file as heard by the user who picked it", async () => {
    const replacement = file("/Band/new/Love So Big.mp3", SHARED_FOLDER);
    vi.mocked(findFilesByName).mockResolvedValue([replacement]);
    renderReplaceTrack("dbid:me");
    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    fireEvent.click(await screen.findByRole("button", { name: "Use this file" }));

    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    const saved: PlaylistData = vi.mocked(uploadFile).mock.calls[0][1];
    expect(saved.heardBy).toEqual({
      "dbid:me": { [other.id]: "1", [replacement.id]: "1" },
    });
  });

  it("moves the track's notes and read marks to the new file", async () => {
    const replacement = file("/Band/new/Love So Big.mp3", SHARED_FOLDER);
    vi.mocked(findFilesByName).mockResolvedValue([replacement]);
    const note = { text: "Louder.", updatedAt: "t1", updatedBy: "dbid:band" };
    renderReplaceTrack(undefined, {
      readBy: { "dbid:me": { [`${missing.id}:note`]: "t1" } },
      trackNotes: { [missing.id]: { note } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find file" }));

    fireEvent.click(await screen.findByRole("button", { name: "Use this file" }));

    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    const saved: PlaylistData = vi.mocked(uploadFile).mock.calls[0][1];
    expect(saved.trackNotes).toEqual({ [replacement.id]: { note } });
    expect(saved.readBy).toEqual({ "dbid:me": { [`${replacement.id}:note`]: "t1" } });
  });

  it("removes the track after a confirming second click", async () => {
    renderReplaceTrack();

    fireEvent.click(screen.getByRole("button", { name: "Remove track" }));
    expect(uploadFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Really remove?" }));

    await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    expect(lastUploadedTracks().map((t) => t.id)).toEqual([other.id]);
  });

  it("offers to try again when the search fails", async () => {
    vi.mocked(findFilesByName)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce([]);
    renderReplaceTrack();

    fireEvent.click(screen.getByRole("button", { name: "Find file" }));
    await screen.findByText("Couldn't search Dropbox.");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("No matching file found in Dropbox");
  });

  it("says so when the save fails", async () => {
    vi.mocked(uploadFile).mockRejectedValue(new TypeError("Failed to fetch"));
    renderReplaceTrack();

    fireEvent.click(screen.getByRole("button", { name: "Remove track" }));
    fireEvent.click(screen.getByRole("button", { name: "Really remove?" }));

    await screen.findByText("Couldn't save the playlist.");
  });
});

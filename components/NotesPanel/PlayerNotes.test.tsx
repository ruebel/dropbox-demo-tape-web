import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { users } from "dropbox";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/services/file";
import { downloadPlaylist } from "@/services/playlists";
import { PlayerNotes } from "@/components/NotesPanel/PlayerNotes";
import { playingPlaylistIdAtom, playingTrackIdAtom } from "@/state/audio";
import { isAuthenticatedAtom } from "@/state/dropbox";
import { notesSettingsAtom } from "@/state/notes";
import { playlistAtom, playlistsAtom } from "@/state/playlists";
import { currentUserAtom } from "@/state/users";
import { Playlist, PlaylistData, PlaylistTrack } from "@/utils/types";

vi.mock("@/services/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/services/notes", () => ({ deleteNotes: vi.fn(), downloadNotes: vi.fn() }));
vi.mock("@/services/playlists", () => ({
  downloadPlaylist: vi.fn(),
  downloadPlaylists: vi.fn(),
  searchPlaylistFiles: vi.fn(),
}));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const second = { id: "id:second", name: "Second Song.mp3" } as PlaylistTrack;

function entry(text: string) {
  return { text, updatedAt: "2026-12-01T10:00:00.000Z", updatedBy: "dbid:band" };
}

function makeDemos(text = "Needs more **bass**.") {
  return {
    data: {
      artist: "The Low Ends",
      title: "Demos",
      trackNotes: { [intro.id]: { lyrics: entry("Streetlights hum"), note: entry(text) } },
      tracks: [intro, second],
    },
    meta: { id: "id:demos", path_lower: "/band/demos.mix", rev: "1" },
  } as unknown as Playlist;
}

const DEMOS = makeDemos();

function makeStore({ isPlaying = true } = {}) {
  const store = createStore();
  store.set(playlistsAtom, [DEMOS]);
  store.set(currentUserAtom, { account_id: "dbid:me" } as users.FullAccount);
  if (isPlaying) {
    store.set(playingPlaylistIdAtom, DEMOS.meta.id);
    store.set(playingTrackIdAtom, intro.id);
  }
  return store;
}

function renderNotes(store: ReturnType<typeof createStore>) {
  return render(
    <Provider store={store}>
      <PlayerNotes />
    </Provider>
  );
}

const dialog = () => screen.queryByRole("dialog");
const editorText = (name: string) => screen.getByRole("textbox", { name }).textContent;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(uploadFile).mockResolvedValue({ ...DEMOS.meta, rev: "2" } as never);
  vi.mocked(downloadPlaylist).mockResolvedValue(DEMOS);
});

afterEach(() => {
  cleanup();
});

describe("PlayerNotes", () => {
  it("shows Notes, Lyrics, and Chords buttons, without an editor", () => {
    const store = makeStore();
    renderNotes(store);

    expect(screen.getByRole("button", { name: "Notes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lyrics" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chords" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens the note on a full screen", () => {
    const store = makeStore();
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    expect(dialog()?.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("dialog", { name: "Intro" })).toBeTruthy();
    expect(screen.getByText("Demos")).toBeTruthy();
    expect(editorText("Note for Intro")).toBe("Needs more bass.");
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("stretches the Notes / Lyrics / Chords control across the screen", () => {
    const store = makeStore();
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    const control = screen.getByRole("group", { name: "Show for Intro" });
    expect(control.className).toMatch("fullWidth");
  });

  it("opens the lyrics on a full screen", () => {
    const store = makeStore();
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

    expect(editorText("Lyrics for Intro")).toBe("Streetlights hum");
    expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
  });

  it("puts a dot on a button whose text has changes the user has not seen", () => {
    const store = createStore();
    store.set(playlistsAtom, [
      { ...DEMOS, data: { ...DEMOS.data, readBy: { "dbid:me": {} } } } as Playlist,
    ]);
    store.set(currentUserAtom, { account_id: "dbid:me" } as users.FullAccount);
    store.set(playingPlaylistIdAtom, DEMOS.meta.id);
    store.set(playingTrackIdAtom, intro.id);
    renderNotes(store);

    expect(screen.getByRole("button", { name: "Notes, unread" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lyrics, unread" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chords" })).toBeTruthy();

    // Opening the note counts it as seen
    fireEvent.click(screen.getByRole("button", { name: "Notes, unread" }));
    fireEvent.click(screen.getByRole("button", { name: "Close notes" }));

    expect(screen.getByRole("button", { name: "Notes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lyrics, unread" })).toBeTruthy();
  });

  it("opens the chords on a full screen", () => {
    const store = makeStore();
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Chords" }));

    expect(screen.getByRole("textbox", { name: "Chords for Intro" })).toBeTruthy();
    expect(store.get(notesSettingsAtom).trackMode).toBe("chords");
  });

  it("always shows the notes in preview", () => {
    const store = makeStore();
    store.set(notesSettingsAtom, { editorMode: "source" });
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    expect(editorText("Note for Intro")).toBe("Needs more bass.");
  });

  it("saves and goes back to the player with the X", async () => {
    const store = makeStore();
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    const content = screen.getByRole("textbox", { name: "Note for Intro" });
    const view = EditorView.findFromDOM(content.closest(".cm-editor") as HTMLElement) as EditorView;
    act(() => {
      view.dispatch({ changes: { from: 0, insert: "Louder. " }, userEvent: "input.type" });
    });

    fireEvent.click(screen.getByRole("button", { name: "Close notes" }));

    expect(dialog()).toBeNull();
    expect(screen.getByRole("button", { name: "Notes" })).toBeTruthy();
    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    const saved: PlaylistData = vi.mocked(uploadFile).mock.calls[0][1];
    expect(saved.trackNotes?.[intro.id]?.note?.text).toBe("Louder. Needs more **bass**.");
  });

  it("closes with Escape", () => {
    const store = makeStore();
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(dialog()).toBeNull();
  });

  it("follows the playing track while it is open", () => {
    const store = makeStore();
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    act(() => store.set(playingTrackIdAtom, second.id));

    expect(screen.getByRole("dialog", { name: "Second Song" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Note for Second Song" })).toBeTruthy();
  });

  it("downloads the playlist again, to show someone else's newer note", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockResolvedValue({
      ...makeDemos("Needs more drums."),
      meta: { ...DEMOS.meta, rev: "3" },
    } as Playlist);
    store.set(isAuthenticatedAtom, true);
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    await waitFor(() => expect(editorText("Note for Intro")).toBe("Needs more drums."));
    expect(downloadPlaylist).toHaveBeenCalledWith(expect.anything(), DEMOS.meta.id);
    // The first visit records every entry as seen, so nothing shows as new
    expect(store.get(playlistAtom(DEMOS.meta.id))?.data.readBy?.["dbid:me"]).toEqual({
      "id:intro:lyrics": "2026-12-01T10:00:00.000Z",
      "id:intro:note": "2026-12-01T10:00:00.000Z",
    });
  });

  it("shows nothing while nothing plays", () => {
    renderNotes(makeStore({ isPlaying: false }));

    expect(screen.queryByRole("button")).toBeNull();
  });
});

import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/api/file";
import { downloadNotes, saveNotes } from "@/api/notes";
import { PlayerNotes } from "@/components/NotesPanel/PlayerNotes";
import { playingPlaylistIdAtom, playingTrackIdAtom } from "@/state/audio";
import { isAuthenticatedAtom } from "@/state/dropbox";
import { notesSettingsAtom, notesStateAtom } from "@/state/notes";
import { playlistsAtom } from "@/state/playlists";
import { Playlist, PlaylistTrack } from "@/utils/types";

vi.mock("@/api/notes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/notes")>()),
  downloadNotes: vi.fn(),
  saveNotes: vi.fn(),
}));
vi.mock("@/api/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

// The last change a downloaded notes file reports
const LAST_CHANGE = { modifiedAt: "2026-11-20T09:00:00Z", modifiedBy: undefined };

const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const second = { id: "id:second", name: "Second Song.mp3" } as PlaylistTrack;
const DEMOS = {
  data: { artist: "The Low Ends", title: "Demos", tracks: [intro, second] },
  meta: { id: "id:demos", path: "/Band/Demos.mix", path_display: "/Band/Demos.mix" },
} as unknown as Playlist;
const NOTES =
  "## Intro\n<!-- track: id:intro -->\n\nNeeds more **bass**.\n\n### Lyrics\n\nStreetlights hum\n";

function makeStore({ isPlaying = true } = {}) {
  const store = createStore();
  store.set(playlistsAtom, [DEMOS]);
  if (isPlaying) {
    store.set(playingPlaylistIdAtom, DEMOS.meta.id);
    store.set(playingTrackIdAtom, intro.id);
  }
  return store;
}

function setLoaded(store: ReturnType<typeof createStore>) {
  store.set(notesStateAtom(DEMOS.meta.id), {
    conflict: null,
    error: null,
    file: { id: "id:notes", path: "/Band/Demos.md", rev: "r1" },
    isSaving: false,
    savedText: NOTES,
    status: "ready",
    text: NOTES,
  });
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
  vi.mocked(downloadNotes).mockResolvedValue({ ...LAST_CHANGE,
    id: "id:notes",
    path: "/Band/Demos.md",
    rev: "r1",
    text: NOTES,
  });
  vi.mocked(saveNotes).mockResolvedValue({ id: "id:notes", path: "/Band/Demos.md", rev: "r2" });
  vi.mocked(uploadFile).mockResolvedValue(DEMOS.meta as never);
});

afterEach(() => {
  cleanup();
});

describe("PlayerNotes", () => {
  it("shows Notes and Lyrics buttons, without an editor", () => {
    const store = makeStore();
    setLoaded(store);
    renderNotes(store);

    expect(screen.getByRole("button", { name: "Notes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lyrics" })).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens the note on a full screen", () => {
    const store = makeStore();
    setLoaded(store);
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    expect(dialog()?.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("dialog", { name: "Intro" })).toBeTruthy();
    expect(screen.getByText("Demos")).toBeTruthy();
    expect(editorText("Note for Intro")).toBe("Needs more bass.");
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("opens the lyrics on a full screen", () => {
    const store = makeStore();
    setLoaded(store);
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

    expect(editorText("Lyrics for Intro")).toBe("Streetlights hum");
    expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
  });

  it("always shows the notes in preview", () => {
    const store = makeStore();
    setLoaded(store);
    store.set(notesSettingsAtom, { editorMode: "source" });
    renderNotes(store);

    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    expect(editorText("Note for Intro")).toBe("Needs more bass.");
  });

  it("saves and goes back to the player with the X", async () => {
    const store = makeStore();
    setLoaded(store);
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
    await waitFor(() => expect(saveNotes).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveNotes).mock.calls[0][2]).toContain("Louder. Needs more **bass**.");
  });

  it("closes with Escape", () => {
    const store = makeStore();
    setLoaded(store);
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(dialog()).toBeNull();
  });

  it("follows the playing track while it is open", () => {
    const store = makeStore();
    setLoaded(store);
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    act(() => store.set(playingTrackIdAtom, second.id));

    expect(screen.getByRole("dialog", { name: "Second Song" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Note for Second Song" })).toBeTruthy();
  });

  it("downloads the notes when they are not loaded yet", async () => {
    const store = makeStore();
    store.set(isAuthenticatedAtom, true);
    renderNotes(store);
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));

    await waitFor(() => expect(editorText("Note for Intro")).toBe("Needs more bass."));
    expect(downloadNotes).toHaveBeenCalledTimes(1);
  });

  it("does not download notes that are already loaded", () => {
    const store = makeStore();
    setLoaded(store);
    store.set(isAuthenticatedAtom, true);
    renderNotes(store);

    expect(downloadNotes).not.toHaveBeenCalled();
  });

  it("shows nothing while nothing plays", () => {
    renderNotes(makeStore({ isPlaying: false }));

    expect(screen.queryByRole("button")).toBeNull();
  });
});

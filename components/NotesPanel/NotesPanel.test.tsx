import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DropboxResponseError } from "dropbox";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/api/file";
import { createNotes, downloadNotes, saveNotes } from "@/api/notes";
import { NotesPanel } from "@/components/NotesPanel/NotesPanel";
import {
  audioStateAtom,
  playingPlaylistIdAtom,
  playingTrackIdAtom,
  seekToAtom,
  startAtAtom,
} from "@/state/audio";
import { isAuthenticatedAtom } from "@/state/dropbox";
import {
  notesSettingsAtom,
  notesStateAtom,
  NotesState,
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

const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const other = { id: "id:other-track", name: "Elsewhere.mp3" } as PlaylistTrack;

function makePlaylist(id: string, title: string, tracks: PlaylistTrack[]) {
  return {
    data: { artist: "The Low Ends", title, tracks },
    meta: { id, path: `/Band/${title}.mix`, path_display: `/Band/${title}.mix` },
  } as unknown as Playlist;
}

const DEMOS = makePlaylist("id:demos", "Demos", [intro]);
const OTHER = makePlaylist("id:other", "Other", [other]);

const NOTES = `# Demos

## Intro
<!-- track: id:intro -->

Needs more **bass**.

### Lyrics

Streetlights hum

## Old Take
<!-- track: id:gone -->

Kept
`;

function readyState(text: string): NotesState {
  return {
    conflict: null,
    error: null,
    file: { id: "id:notes", path: "/Band/Demos.md", rev: "r1" },
    isSaving: false,
    savedText: text,
    status: "ready",
    text,
  };
}

function makeStore() {
  const store = createStore();
  store.set(playlistsAtom, [DEMOS, OTHER]);
  store.set(notesStateAtom(DEMOS.meta.id), readyState(NOTES));
  return store;
}

function renderPanel(store: ReturnType<typeof createStore>) {
  return render(
    <Provider store={store}>
      <NotesPanel playlistId={DEMOS.meta.id} />
    </Provider>
  );
}

const editorText = (name: string) =>
  screen.getByRole("textbox", { name }).textContent;

// The CodeMirror view of the editor with this name
function getView(name: string) {
  const content = screen.getByRole("textbox", { name });
  return EditorView.findFromDOM(content.closest(".cm-editor") as HTMLElement) as EditorView;
}

// A store whose notes have a timestamp in the intro's note
function makeStoreWithTimestamp() {
  const store = makeStore();
  store.set(
    notesStateAtom(DEMOS.meta.id),
    readyState(NOTES.replace("Needs more **bass**.", "Needs more **bass** at 1:20."))
  );
  return store;
}

function clickTimestamp(text: string) {
  const timestamp = screen.getByText(text, { selector: ".cm-lp-time" });
  act(() => {
    timestamp.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  });
}

// Types at the start of the text, the way the user would
function typeAtStart(view: EditorView, text: string) {
  act(() => {
    view.dispatch({ changes: { from: 0, insert: text }, userEvent: "input.type" });
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  // The first save links the notes file to the playlist, which saves the
  // playlist file
  vi.mocked(uploadFile).mockResolvedValue(DEMOS.meta as never);
});

afterEach(() => {
  cleanup();
});

describe("NotesPanel", () => {
  describe("Playlist tab", () => {
    it("shows the notes file's path and its text with marks hidden", () => {
      renderPanel(makeStore());

      expect(screen.getByText("/Band/Demos.md")).toBeTruthy();
      expect(editorText("Notes for Demos")).toContain("Needs more bass.");
      expect(editorText("Notes for Demos")).not.toContain("<!-- track: id:intro -->");
    });

    it("labels a section whose track is not in the playlist", () => {
      renderPanel(makeStore());

      expect(screen.getByText("Not in this playlist")).toBeTruthy();
    });

    it("plays a section's track from a timestamp the user clicks", () => {
      const store = makeStoreWithTimestamp();
      renderPanel(store);

      clickTimestamp("1:20");

      expect(store.get(playingPlaylistIdAtom)).toBe(DEMOS.meta.id);
      expect(store.get(playingTrackIdAtom)).toBe(intro.id);
      expect(store.get(audioStateAtom)).toBe("loading");
      expect(store.get(startAtAtom)).toEqual({ ms: 80_000, trackId: intro.id });
    });

    it("shows the text as it is in source mode, and keeps the choice", () => {
      const store = makeStore();
      renderPanel(store);

      fireEvent.click(screen.getByRole("button", { name: "Source" }));

      expect(editorText("Notes for Demos")).toContain("<!-- track: id:intro -->");
      expect(store.get(notesSettingsAtom).editorMode).toBe("source");
    });

    it("changes the notes as the user types, and saves when they leave", async () => {
      const store = makeStore();
      vi.mocked(saveNotes).mockResolvedValue({ id: "id:notes", path: "/Band/Demos.md", rev: "r2" });
      renderPanel(store);
      const view = getView("Notes for Demos");

      act(() => view.focus());
      typeAtStart(view, "Mixed in November.\n");

      expect(store.get(notesStateAtom(DEMOS.meta.id)).text).toBe(
        `Mixed in November.\n${NOTES}`
      );
      expect(saveNotes).not.toHaveBeenCalled();

      act(() => view.contentDOM.blur());

      await waitFor(() =>
        expect(saveNotes).toHaveBeenCalledWith(
          expect.anything(),
          "id:notes",
          `Mixed in November.\n${NOTES}`,
          "r1"
        )
      );
    });

    it("shows a message when the notes could not load", () => {
      const store = makeStore();
      store.set(notesStateAtom(DEMOS.meta.id), {
        ...readyState(""),
        error: new TypeError("Failed to fetch"),
        status: "error",
      });
      renderPanel(store);

      expect(screen.getByRole("alert").textContent).toBe(
        "Couldn't load the notes. Check your connection."
      );
    });
  });

  describe("Track tab", () => {
    function showTrackTab(store: ReturnType<typeof createStore>) {
      store.set(notesSettingsAtom, { panelTab: "track" });
      renderPanel(store);
    }

    it("asks the user to play a track when nothing plays", () => {
      showTrackTab(makeStore());

      expect(screen.getByText("Play a track to see its notes.")).toBeTruthy();
    });

    it("shows the playing track and its note", () => {
      const store = makeStore();
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);

      expect(screen.getByRole("heading", { name: "Intro" })).toBeTruthy();
      expect(screen.getByText("Demos")).toBeTruthy();
      expect(editorText("Note for Intro")).toBe("Needs more bass.");
      // The bottom bar has the playback buttons
      expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    });

    it("moves the playing track to a timestamp the user clicks", () => {
      const store = makeStoreWithTimestamp();
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      store.set(audioStateAtom, "playing");
      showTrackTab(store);

      clickTimestamp("1:20");

      expect(store.get(seekToAtom)).toBe(80_000);
      expect(store.get(audioStateAtom)).toBe("playing");
    });

    it("shows the note as plain text in source mode", () => {
      const store = makeStore();
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);

      fireEvent.click(screen.getByRole("button", { name: "Source" }));

      expect(editorText("Note for Intro")).toBe("Needs more **bass**.");
    });

    it("shows the lyrics, and keeps the choice", () => {
      const store = makeStore();
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);

      fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

      expect(editorText("Lyrics for Intro")).toBe("Streetlights hum");
      expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
    });

    it("shows the notes of a track from another playlist", () => {
      const store = makeStore();
      store.set(notesStateAtom(OTHER.meta.id), readyState(
        "## Elsewhere\n<!-- track: id:other-track -->\n\nFrom the other playlist\n"
      ));
      store.set(playingPlaylistIdAtom, OTHER.meta.id);
      store.set(playingTrackIdAtom, other.id);
      showTrackTab(store);

      expect(screen.getByText("Other")).toBeTruthy();
      expect(editorText("Note for Elsewhere")).toBe("From the other playlist");
    });

    it("writes what the user types into the track's section", () => {
      const store = makeStore();
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);

      typeAtStart(getView("Note for Intro"), "Louder. ");

      expect(store.get(notesStateAtom(DEMOS.meta.id)).text).toContain(
        "## Intro\n<!-- track: id:intro -->\n\nLouder. Needs more **bass**.\n\n### Lyrics"
      );
    });

    it("adds a section for a track without one", () => {
      const store = makeStore();
      const second = { id: "id:second", name: "Second.mp3" } as PlaylistTrack;
      store.set(playlistsAtom, [{ ...DEMOS, data: { ...DEMOS.data, tracks: [intro, second] } }]);
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, second.id);
      showTrackTab(store);

      expect(getView("Note for Second").state.doc.toString()).toBe("");
      typeAtStart(getView("Note for Second"), "First idea");

      expect(store.get(notesStateAtom(DEMOS.meta.id)).text).toContain(
        "## Second\n<!-- track: id:second -->\n\nFirst idea\n"
      );
    });

    it("saves the edits when the user switches to the lyrics", async () => {
      const store = makeStore();
      vi.mocked(saveNotes).mockResolvedValue({ id: "id:notes", path: "/Band/Demos.md", rev: "r2" });
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");

      fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

      await waitFor(() => expect(saveNotes).toHaveBeenCalledTimes(1));
      expect(vi.mocked(saveNotes).mock.calls[0][2]).toContain("Louder. Needs more");
    });

    it("saves the edits when the next track starts", async () => {
      const store = makeStore();
      vi.mocked(saveNotes).mockResolvedValue({ id: "id:notes", path: "/Band/Demos.md", rev: "r2" });
      const second = { id: "id:second", name: "Second.mp3" } as PlaylistTrack;
      store.set(playlistsAtom, [{ ...DEMOS, data: { ...DEMOS.data, tracks: [intro, second] } }]);
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      showTrackTab(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");

      act(() => store.set(playingTrackIdAtom, second.id));

      await waitFor(() => expect(saveNotes).toHaveBeenCalledTimes(1));
      expect(vi.mocked(saveNotes).mock.calls[0][2]).toContain("Louder. Needs more");
      expect(screen.getByRole("textbox", { name: "Note for Second" })).toBeTruthy();
    });
  });

  describe("saving", () => {
    it("shows a spinner, read as Saving, while a save runs", () => {
      const store = makeStore();
      store.set(notesStateAtom(DEMOS.meta.id), { ...readyState(NOTES), isSaving: true });
      renderPanel(store);

      expect(screen.getByRole("status").textContent).toBe("Saving…");
    });

    it("shows no spinner when no save runs", () => {
      renderPanel(makeStore());

      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("offers to try again after a save failed", async () => {
      const store = makeStore();
      store.set(notesStateAtom(DEMOS.meta.id), {
        ...readyState(NOTES),
        error: new TypeError("Failed to fetch"),
        text: `${NOTES}More\n`,
      });
      vi.mocked(saveNotes).mockResolvedValue({ id: "id:notes", path: "/Band/Demos.md", rev: "r2" });
      renderPanel(store);

      expect(screen.getByRole("alert").textContent).toContain(
        "Couldn't save the notes. Your changes are kept."
      );
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(saveNotes).toHaveBeenCalledTimes(1);
    });

    it("shows the user's text that could not be merged, to copy or dismiss", async () => {
      const store = makeStore();
      store.set(notesStateAtom(DEMOS.meta.id), {
        ...readyState(NOTES),
        conflict: {
          items: [{ field: "lyrics", text: "My lyrics", trackId: intro.id }],
          kind: "tracks",
        },
      });
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      renderPanel(store);

      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("Someone else changed these notes");
      expect(alert.textContent).toContain("Intro: lyrics");
      expect(alert.textContent).toContain("My lyrics");

      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy());
      expect(writeText).toHaveBeenCalledWith("My lyrics");

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("merges with someone else's change when the user's save conflicts", async () => {
      const store = makeStore();
      vi.mocked(saveNotes)
        .mockRejectedValueOnce(
          new DropboxResponseError(409, {}, { error_summary: "path/conflict/file/.." })
        )
        .mockResolvedValueOnce({ id: "id:notes", path: "/Band/Demos.md", rev: "r3" });
      vi.mocked(downloadNotes).mockResolvedValue({
        id: "id:notes",
        path: "/Band/Demos.md",
        rev: "r2",
        text: NOTES.replace("Kept", "Kept, they said"),
      });
      store.set(playingPlaylistIdAtom, DEMOS.meta.id);
      store.set(playingTrackIdAtom, intro.id);
      store.set(notesSettingsAtom, { panelTab: "track" });
      renderPanel(store);
      const view = getView("Note for Intro");

      act(() => view.focus());
      typeAtStart(view, "Louder. ");
      act(() => view.contentDOM.blur());

      await waitFor(() => expect(saveNotes).toHaveBeenCalledTimes(2));
      const saved = vi.mocked(saveNotes).mock.calls[1][2];
      expect(saved).toContain("Louder. Needs more **bass**.");
      expect(saved).toContain("Kept, they said");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("saves 2 seconds after the user stops typing, while the editor has focus", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        vi.mocked(saveNotes).mockResolvedValue({
          id: "id:notes",
          path: "/Band/Demos.md",
          rev: "r2",
        });
        const store = makeStore();
        store.set(playingPlaylistIdAtom, DEMOS.meta.id);
        store.set(playingTrackIdAtom, intro.id);
        store.set(notesSettingsAtom, { panelTab: "track" });
        renderPanel(store);
        const view = getView("Note for Intro");
        act(() => view.focus());

        typeAtStart(view, "Louder. ");
        act(() => vi.advanceTimersByTime(1999));
        expect(saveNotes).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTime(1));

        expect(view.hasFocus).toBe(true);
        expect(saveNotes).toHaveBeenCalledTimes(1);
        expect(vi.mocked(saveNotes).mock.calls[0][2]).toContain("Louder. Needs more **bass**.");
      } finally {
        vi.useRealTimers();
      }
    });

    describe("when a save merges while the user types", () => {
      // The next save conflicts, and the file in Dropbox is `theirs`
      function conflictWith(theirs: string) {
        vi.mocked(saveNotes)
          .mockRejectedValueOnce(
            new DropboxResponseError(409, {}, { error_summary: "path/conflict/file/.." })
          )
          .mockResolvedValueOnce({ id: "id:notes", path: "/Band/Demos.md", rev: "r3" });
        vi.mocked(downloadNotes).mockResolvedValue({
          id: "id:notes",
          path: "/Band/Demos.md",
          rev: "r2",
          text: theirs,
        });
      }

      it("shows someone else's change in the Playlist tab and keeps it", async () => {
        const store = makeStore();
        conflictWith(NOTES.replace("Kept", "Kept, they said"));
        renderPanel(store);
        const view = getView("Notes for Demos");
        act(() => view.focus());
        const at = view.state.doc.toString().indexOf("Needs more");
        act(() => {
          view.dispatch({ changes: { from: at, insert: "Louder. " }, userEvent: "input.type" });
        });

        // Saves while the editor has focus
        await act(() => store.set(saveNotesAtom, DEMOS.meta.id));
        typeAtStart(view, "Hi. ");

        expect(view.hasFocus).toBe(true);
        const { text } = store.get(notesStateAtom(DEMOS.meta.id));
        expect(view.state.doc.toString()).toBe(text);
        expect(text).toContain("Louder. Needs more **bass**.");
        expect(text).toContain("Kept, they said");
      });

      it("shows their note in the Track tab when both changed it", async () => {
        const store = makeStore();
        conflictWith(NOTES.replace("Needs more **bass**.", "Needs more drums."));
        store.set(playingPlaylistIdAtom, DEMOS.meta.id);
        store.set(playingTrackIdAtom, intro.id);
        store.set(notesSettingsAtom, { panelTab: "track" });
        renderPanel(store);
        const view = getView("Note for Intro");
        act(() => view.focus());
        typeAtStart(view, "Louder. ");

        await act(() => store.set(saveNotesAtom, DEMOS.meta.id));

        // Their note, with the user's text in the conflict message
        expect(view.state.doc.toString()).toBe("Needs more drums.");
        expect(screen.getByRole("alert").textContent).toContain(
          "Louder. Needs more **bass**."
        );

        typeAtStart(view, "Also ");

        expect(store.get(trackNotesAtom(DEMOS.meta.id)).get(intro.id)?.note).toBe(
          "Also Needs more drums."
        );
      });
    });

    it("warns before the page closes with unsaved notes", () => {
      const store = makeStore();
      store.set(notesStateAtom(DEMOS.meta.id), { ...readyState(NOTES), text: `${NOTES}More\n` });
      renderPanel(store);

      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });

    it("does not warn when the notes are saved", () => {
      renderPanel(makeStore());

      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });
  });

  it("switches tabs and keeps the choice", () => {
    const store = makeStore();
    renderPanel(store);

    fireEvent.click(screen.getByRole("tab", { name: "Track" }));

    expect(screen.getByRole("tab", { name: "Track" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "Track" })).toBeTruthy();
    expect(store.get(notesSettingsAtom).panelTab).toBe("track");
  });

  it("hides itself with the close button", () => {
    const store = makeStore();
    renderPanel(store);

    fireEvent.click(screen.getByRole("button", { name: "Hide notes" }));

    expect(screen.queryByRole("complementary", { name: "Notes" })).toBeNull();
    expect(store.get(notesSettingsAtom).isPanelOpen).toBe(false);
  });

  describe("resizing", () => {
    // jsdom's window is 1024px wide, so the panel can be 360px to 512px
    const panelWidth = () =>
      (screen.getByRole("complementary", { name: "Notes" }) as HTMLElement).style.width;
    const handle = () => screen.getByRole("separator", { name: "Resize notes" });

    it("starts at the saved width", () => {
      const store = makeStore();
      store.set(notesSettingsAtom, { panelWidth: 450 });
      renderPanel(store);

      expect(panelWidth()).toBe("450px");
      expect(handle().getAttribute("aria-valuenow")).toBe("450");
    });

    it("gets wider as the user drags left, and saves the width at the end", () => {
      const store = makeStore();
      renderPanel(store);

      fireEvent.pointerDown(handle(), { clientX: 600, pointerId: 1 });
      fireEvent.pointerMove(handle(), { clientX: 500, pointerId: 1 });

      expect(panelWidth()).toBe("480px");
      expect(store.get(notesSettingsAtom).panelWidth).toBe(380);

      fireEvent.pointerUp(handle(), { clientX: 500, pointerId: 1 });

      expect(store.get(notesSettingsAtom).panelWidth).toBe(480);
    });

    it("stays between the smallest width and half the window", () => {
      const store = makeStore();
      renderPanel(store);

      fireEvent.pointerDown(handle(), { clientX: 600, pointerId: 1 });
      fireEvent.pointerMove(handle(), { clientX: 0, pointerId: 1 });
      expect(panelWidth()).toBe("512px");

      fireEvent.pointerMove(handle(), { clientX: 1000, pointerId: 1 });
      expect(panelWidth()).toBe("360px");
    });

    it("changes the width with the arrow keys", () => {
      const store = makeStore();
      renderPanel(store);

      fireEvent.keyDown(handle(), { key: "ArrowLeft" });
      expect(store.get(notesSettingsAtom).panelWidth).toBe(400);

      fireEvent.keyDown(handle(), { key: "ArrowRight" });
      fireEvent.keyDown(handle(), { key: "ArrowRight" });
      expect(store.get(notesSettingsAtom).panelWidth).toBe(360);
    });

    it("goes back to the default width on a double-click", () => {
      const store = makeStore();
      store.set(notesSettingsAtom, { panelWidth: 500 });
      renderPanel(store);

      fireEvent.doubleClick(handle());

      expect(store.get(notesSettingsAtom).panelWidth).toBe(380);
    });

    it("fits a smaller window without changing the saved width", () => {
      const store = makeStore();
      store.set(notesSettingsAtom, { panelWidth: 500 });
      renderPanel(store);

      act(() => {
        window.innerWidth = 800;
        window.dispatchEvent(new Event("resize"));
      });

      expect(panelWidth()).toBe("400px");
      expect(store.get(notesSettingsAtom).panelWidth).toBe(500);
      window.innerWidth = 1024;
    });
  });

  it("loads the page's notes and the playing track's playlist notes", async () => {
    const store = makeStore();
    store.set(playingPlaylistIdAtom, OTHER.meta.id);
    vi.mocked(downloadNotes).mockResolvedValue(null);
    renderPanel(store);

    act(() => store.set(isAuthenticatedAtom, true));

    await waitFor(() => expect(downloadNotes).toHaveBeenCalledTimes(2));
    expect(vi.mocked(downloadNotes).mock.calls.map(([, path]) => path)).toEqual([
      "/Band/Demos.md",
      "/Band/Other.md",
    ]);
  });
});

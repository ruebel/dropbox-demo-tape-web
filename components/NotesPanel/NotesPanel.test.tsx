import { currentCompletions } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DropboxResponseError, users } from "dropbox";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { uploadFile } from "@/services/file";
import { downloadPlaylist } from "@/services/playlists";
import { NotesPanel } from "@/components/NotesPanel/NotesPanel";
import {
  audioStateAtom,
  playingPlaylistIdAtom,
  playingTrackIdAtom,
  seekToAtom,
} from "@/state/audio";
import { isAuthenticatedAtom } from "@/state/dropbox";
import { notesSettingsAtom } from "@/state/notes";
import { playlistAtom, playlistsAtom } from "@/state/playlists";
import { selectedTrackAtom } from "@/state/selection";
import {
  saveTrackNotesAtom,
  trackNotesStateAtom,
  TrackNotesState,
  trackTextsAtom,
} from "@/state/trackNotes";
import { currentUserAtom, usersAtom } from "@/state/users";
import { Playlist, PlaylistData, PlaylistTrack, TrackNotes, UserMap } from "@/utils/types";

vi.mock("@/services/file", () => ({ uploadFile: vi.fn() }));
vi.mock("@/services/notes", () => ({ deleteNotes: vi.fn(), downloadNotes: vi.fn() }));
vi.mock("@/services/playlists", () => ({
  downloadPlaylist: vi.fn(),
  downloadPlaylists: vi.fn(),
  searchPlaylistFiles: vi.fn(),
}));
vi.mock("@/hooks/useErrorTracking", () => ({ logError: vi.fn() }));

type Store = ReturnType<typeof createStore>;

const intro = { id: "id:intro", name: "Intro.mp3" } as PlaylistTrack;
const second = { id: "id:second", name: "Second.mp3" } as PlaylistTrack;
const other = { id: "id:other-track", name: "Elsewhere.mp3" } as PlaylistTrack;

function entry(text: string) {
  return { text, updatedAt: "2026-12-01T10:00:00.000Z", updatedBy: "dbid:band" };
}

const INTRO_NOTES: TrackNotes = {
  lyrics: entry("Streetlights hum"),
  note: entry("Needs more **bass**."),
};

function makePlaylist(
  id: string,
  title: string,
  tracks: PlaylistTrack[],
  data: Partial<PlaylistData> = {}
) {
  return {
    data: { artist: "The Low Ends", title, tracks, ...data },
    meta: { id, path_lower: `/band/${title.toLowerCase()}.mix`, rev: "1" },
  } as unknown as Playlist;
}

const DEMOS = makePlaylist("id:demos", "Demos", [intro, second], {
  trackNotes: { [intro.id]: INTRO_NOTES },
});
const OTHER = makePlaylist("id:other", "Other", [other], {
  trackNotes: { [other.id]: { note: entry("From the other playlist") } },
});

function makeStore(demos = DEMOS) {
  const store = createStore();
  store.set(playlistsAtom, [demos, OTHER]);
  store.set(currentUserAtom, { account_id: "dbid:me" } as users.FullAccount);
  return store;
}

// A store whose intro note has a timestamp
function makeStoreWithTimestamp() {
  return makeStore({
    ...DEMOS,
    data: {
      ...DEMOS.data,
      trackNotes: {
        [intro.id]: { ...INTRO_NOTES, note: entry("Needs more **bass** at 1:20.") },
      },
    },
  });
}

function renderPanel(store: Store) {
  return render(
    <Provider store={store}>
      <NotesPanel playlistId={DEMOS.meta.id} />
    </Provider>
  );
}

// Plays a track, so the panel shows its notes and their save status
function play(store: Store, track = intro, playlistId = DEMOS.meta.id) {
  store.set(playingPlaylistIdAtom, playlistId);
  store.set(playingTrackIdAtom, track.id);
}

function setNotesState(store: Store, update: Partial<TrackNotesState>) {
  store.set(trackNotesStateAtom(DEMOS.meta.id), (state) => ({ ...state, ...update }));
}

const editorText = (name: string) =>
  screen.getByRole("textbox", { name }).textContent;

// The CodeMirror view of the editor with this name
function getView(name: string) {
  const content = screen.getByRole("textbox", { name });
  return EditorView.findFromDOM(content.closest(".cm-editor") as HTMLElement) as EditorView;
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

// The playlist data of the last upload
const lastUpload = () => vi.mocked(uploadFile).mock.lastCall?.[1] as PlaylistData;

const savedIntro = (store: Store) =>
  store.get(playlistAtom(DEMOS.meta.id))?.data.trackNotes?.[intro.id];

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(uploadFile).mockImplementation(
    async (_dbx, _data, path) => ({ id: DEMOS.meta.id, path_lower: path, rev: "2" }) as never
  );
});

afterEach(() => {
  cleanup();
});

describe("NotesPanel", () => {
  describe("the playing track", () => {
    it("asks the user to play a track when nothing plays", () => {
      renderPanel(makeStore());

      expect(screen.getByText("Select or play a track to see its notes.")).toBeTruthy();
    });

    it("shows the playing track and its note", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);

      expect(screen.getByRole("heading", { name: "Intro" })).toBeTruthy();
      expect(screen.getByText("Demos")).toBeTruthy();
      expect(editorText("Note for Intro")).toBe("Needs more bass.");
      // The bottom bar has the playback buttons
      expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    });

    it("shows the selected track instead, and the playing track once it is cleared", () => {
      const store = makeStore();
      play(store, second);
      store.set(selectedTrackAtom, { playlistId: DEMOS.meta.id, trackId: intro.id });
      renderPanel(store);

      expect(screen.getByRole("heading", { name: "Intro" })).toBeTruthy();
      expect(editorText("Note for Intro")).toBe("Needs more bass.");

      act(() => store.set(selectedTrackAtom, null));

      expect(screen.getByRole("heading", { name: "Second" })).toBeTruthy();
    });

    it("plays the selected track from a timestamp the user clicks", () => {
      const store = makeStoreWithTimestamp();
      play(store, second);
      store.set(selectedTrackAtom, { playlistId: DEMOS.meta.id, trackId: intro.id });
      renderPanel(store);

      clickTimestamp("1:20");

      expect(store.get(playingTrackIdAtom)).toBe(intro.id);
      expect(store.get(selectedTrackAtom)).toBeNull();
    });

    it("moves the playing track to a timestamp the user clicks", () => {
      const store = makeStoreWithTimestamp();
      play(store);
      store.set(audioStateAtom, "playing");
      renderPanel(store);

      clickTimestamp("1:20");

      expect(store.get(seekToAtom)).toBe(80_000);
      expect(store.get(audioStateAtom)).toBe("playing");
    });

    it("shows the note as plain text in source mode, and keeps the choice", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);

      fireEvent.click(screen.getByRole("button", { name: "Source" }));

      expect(editorText("Note for Intro")).toBe("Needs more **bass**.");
      expect(store.get(notesSettingsAtom).editorMode).toBe("source");
    });

    it("shows the lyrics, and keeps the choice", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);

      fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

      expect(editorText("Lyrics for Intro")).toBe("Streetlights hum");
      expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
    });

    it("shows the chords as plain text, with the Preview / Source control", () => {
      const store = makeStore({
        ...DEMOS,
        data: {
          ...DEMOS.data,
          trackNotes: { [intro.id]: { ...INTRO_NOTES, chords: entry("G   **C**") } },
        },
      });
      play(store);
      renderPanel(store);

      fireEvent.click(screen.getByRole("button", { name: "Chords" }));

      expect(editorText("Chords for Intro")).toBe("G   **C**");
      expect(screen.getByRole("group", { name: "Editor mode" })).toBeTruthy();
      expect(store.get(notesSettingsAtom).trackMode).toBe("chords");
    });

    it("saves the chords the user types", async () => {
      const store = makeStore();
      store.set(notesSettingsAtom, { trackMode: "chords" });
      play(store);
      renderPanel(store);
      const view = getView("Chords for Intro");
      act(() => view.focus());

      typeAtStart(view, "G    C\n");
      act(() => view.contentDOM.blur());

      await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
      expect(lastUpload().trackNotes?.[intro.id]?.chords?.text).toBe("G    C\n");
    });

    it("lists the people who wrote notes when the user types @", async () => {
      const store = makeStore();
      store.set(usersAtom, {
        "dbid:band": { account_id: "dbid:band", name: { display_name: "Sam Lee" } },
      } as unknown as UserMap);
      play(store);
      renderPanel(store);
      const view = getView("Note for Intro");
      act(() => view.focus());

      act(() => {
        view.dispatch({
          changes: { from: 0, insert: "@" },
          selection: { anchor: 1 },
          userEvent: "input.type",
        });
      });

      await waitFor(() => {
        expect(currentCompletions(view.state).map((option) => option.label)).toEqual([
          "Sam Lee",
        ]);
      });
    });

    it("highlights a tag of the user", () => {
      const store = makeStore({
        ...DEMOS,
        data: {
          ...DEMOS.data,
          trackNotes: { [intro.id]: { note: entry("Ask @[Me](dbid:me)") } },
        },
      });
      play(store);
      renderPanel(store);

      expect(screen.getByText("@Me").classList.contains("cm-lp-mentionMe")).toBe(true);
    });

    it("shows the notes of a track from another playlist", () => {
      const store = makeStore();
      play(store, other, OTHER.meta.id);
      renderPanel(store);

      expect(screen.getByText("Other")).toBeTruthy();
      expect(editorText("Note for Elsewhere")).toBe("From the other playlist");
    });

    it("keeps what the user types as an unsaved edit", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);

      typeAtStart(getView("Note for Intro"), "Louder. ");

      expect(store.get(trackTextsAtom(DEMOS.meta.id)).get(intro.id)?.note).toBe(
        "Louder. Needs more **bass**."
      );
      expect(savedIntro(store)).toEqual(INTRO_NOTES);
    });

    it("starts empty for a track without notes", () => {
      const store = makeStore();
      play(store, second);
      renderPanel(store);

      expect(getView("Note for Second").state.doc.toString()).toBe("");
      typeAtStart(getView("Note for Second"), "First idea");

      expect(store.get(trackTextsAtom(DEMOS.meta.id)).get(second.id)).toEqual({
        note: "First idea",
      });
    });

    it("saves the edits when the user switches to the lyrics", async () => {
      const store = makeStore();
      play(store);
      renderPanel(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");

      fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));

      await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
      expect(lastUpload().trackNotes?.[intro.id]?.note?.text).toBe("Louder. Needs more **bass**.");
    });

    it("saves the edits when the next track starts", async () => {
      const store = makeStore();
      play(store);
      renderPanel(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");

      act(() => store.set(playingTrackIdAtom, second.id));

      await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
      expect(lastUpload().trackNotes?.[intro.id]?.note?.text).toBe("Louder. Needs more **bass**.");
      expect(screen.getByRole("textbox", { name: "Note for Second" })).toBeTruthy();
    });

    describe("with notes still in an old notes file", () => {
      const LINKED = { ...DEMOS, data: { ...DEMOS.data, notes: { id: "id:md", path: "/Band/Demos.md" } } };

      it("shows a progress bar while the notes move into the playlist", () => {
        const store = makeStore(LINKED);
        setNotesState(store, { isRefreshing: true });
        play(store);
        renderPanel(store);

        expect(screen.queryByRole("textbox")).toBeNull();
        expect(screen.queryByRole("alert")).toBeNull();
      });

      it("shows a message when the notes could not move", () => {
        const store = makeStore(LINKED);
        play(store);
        renderPanel(store);

        expect(screen.getByRole("alert").textContent).toBe(
          "Couldn't load the notes. Check your connection."
        );
      });
    });
  });

  describe("unread changes", () => {
    // The user saw the intro's note and lyrics before the band changed them
    function makeUnreadStore() {
      const old = "2026-11-01T10:00:00.000Z";
      return makeStore({
        ...DEMOS,
        data: { ...DEMOS.data, readBy: { "dbid:me": { "id:intro:lyrics": old, "id:intro:note": old } } },
      });
    }

    it("marks the shown note as seen, and puts a dot on the other unread text", () => {
      const store = makeUnreadStore();
      play(store);
      renderPanel(store);

      expect(screen.getByRole("button", { name: "Notes" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Lyrics, unread" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Chords" })).toBeTruthy();
      expect(store.get(trackNotesStateAtom(DEMOS.meta.id)).seen).toEqual({
        "id:intro:note": "2026-12-01T10:00:00.000Z",
      });
    });

    it("marks the lyrics as seen when the user opens them", () => {
      const store = makeUnreadStore();
      play(store);
      renderPanel(store);

      fireEvent.click(screen.getByRole("button", { name: "Lyrics, unread" }));

      expect(screen.getByRole("button", { name: "Lyrics" })).toBeTruthy();
      expect(Object.keys(store.get(trackNotesStateAtom(DEMOS.meta.id)).seen)).toEqual([
        "id:intro:note",
        "id:intro:lyrics",
      ]);
    });

    it("does not mark a text as seen while the page is hidden", () => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      try {
        const store = makeUnreadStore();
        play(store);
        renderPanel(store);

        expect(screen.getByRole("button", { name: "Notes, unread" })).toBeTruthy();
        expect(store.get(trackNotesStateAtom(DEMOS.meta.id)).seen).toEqual({});
      } finally {
        vi.restoreAllMocks();
      }
    });

    it("shows nothing on a phone, so nothing counts as seen", () => {
      const matchMedia = vi.fn().mockReturnValue({
        addEventListener: vi.fn(),
        matches: true,
        removeEventListener: vi.fn(),
      });
      Object.assign(window, { matchMedia });
      try {
        const store = makeUnreadStore();
        play(store);
        renderPanel(store);

        expect(matchMedia).toHaveBeenCalledWith("(max-width: 768px)");
        expect(screen.queryByRole("complementary")).toBeNull();
        expect(store.get(trackNotesStateAtom(DEMOS.meta.id)).seen).toEqual({});
      } finally {
        Object.assign(window, { matchMedia: undefined });
      }
    });
  });

  describe("saving", () => {
    it("shows a spinner, read as Saving, while a save runs", () => {
      const store = makeStore();
      setNotesState(store, { isSaving: true });
      play(store);
      renderPanel(store);

      expect(screen.getByRole("status").textContent).toBe("Saving…");
    });

    it("shows no spinner when no save runs", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);

      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("offers to try again after a save failed", async () => {
      const store = makeStore();
      play(store);
      renderPanel(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");
      act(() => setNotesState(store, { error: new TypeError("Failed to fetch") }));

      expect(screen.getByRole("alert").textContent).toContain(
        "Couldn't save the notes. Your changes are kept."
      );
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(uploadFile).toHaveBeenCalledTimes(1);
    });

    it("shows the user's text that could not be saved, to copy or dismiss", async () => {
      const store = makeStore();
      setNotesState(store, {
        conflicts: [
          { field: "lyrics", text: "My lyrics", trackId: intro.id },
          { field: "chords", text: "G  C", trackId: intro.id },
        ],
      });
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { clipboard: { writeText } });
      play(store);
      renderPanel(store);

      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("Someone else changed these notes");
      expect(alert.textContent).toContain("Intro: lyrics");
      expect(alert.textContent).toContain("Intro: chords");
      expect(alert.textContent).toContain("My lyrics");

      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy());
      expect(writeText).toHaveBeenCalledWith("My lyrics\n\nG  C");

      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps someone else's other changes when the user's save conflicts", async () => {
      const store = makeStore();
      vi.mocked(uploadFile).mockRejectedValueOnce(
        new DropboxResponseError(409, {}, { error_summary: "path/conflict/file/.." })
      );
      vi.mocked(downloadPlaylist).mockResolvedValue({
        ...DEMOS,
        data: {
          ...DEMOS.data,
          trackNotes: { ...DEMOS.data.trackNotes, [second.id]: { note: entry("Their note") } },
        },
        meta: { ...DEMOS.meta, rev: "5" },
      } as Playlist);
      play(store);
      renderPanel(store);
      const view = getView("Note for Intro");

      act(() => view.focus());
      typeAtStart(view, "Louder. ");
      act(() => view.contentDOM.blur());

      await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
      expect(lastUpload().trackNotes?.[intro.id]?.note?.text).toBe("Louder. Needs more **bass**.");
      expect(lastUpload().trackNotes?.[second.id]?.note?.text).toBe("Their note");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("saves 2 seconds after the user stops typing, while the editor has focus", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const store = makeStore();
        play(store);
        renderPanel(store);
        const view = getView("Note for Intro");
        act(() => view.focus());

        typeAtStart(view, "Louder. ");
        act(() => vi.advanceTimersByTime(1999));
        expect(uploadFile).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTime(1));

        expect(view.hasFocus).toBe(true);
        expect(uploadFile).toHaveBeenCalledTimes(1);
        expect(lastUpload().trackNotes?.[intro.id]?.note?.text).toBe(
          "Louder. Needs more **bass**."
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows their note when both changed it, and the user's in the message", async () => {
      const store = makeStore();
      play(store);
      renderPanel(store);
      const view = getView("Note for Intro");
      act(() => view.focus());
      typeAtStart(view, "Louder. ");

      // Their change arrives with a sync before the save
      act(() =>
        store.set(playlistsAtom, [
          {
            ...DEMOS,
            data: {
              ...DEMOS.data,
              trackNotes: { [intro.id]: { ...INTRO_NOTES, note: entry("Needs more drums.") } },
            },
          },
          OTHER,
        ])
      );
      await act(() => store.set(saveTrackNotesAtom, DEMOS.meta.id));

      expect(uploadFile).not.toHaveBeenCalled();
      expect(view.state.doc.toString()).toBe("Needs more drums.");
      expect(screen.getByRole("alert").textContent).toContain("Louder. Needs more **bass**.");

      typeAtStart(view, "Also ");

      expect(store.get(trackTextsAtom(DEMOS.meta.id)).get(intro.id)?.note).toBe(
        "Also Needs more drums."
      );
    });

    it("warns before the page closes with unsaved notes", () => {
      const store = makeStore();
      play(store);
      renderPanel(store);
      typeAtStart(getView("Note for Intro"), "Louder. ");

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

  it("is named by its title and has no tabs", () => {
    renderPanel(makeStore());

    expect(screen.getByRole("complementary", { name: "Notes" })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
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

  it("downloads the page's playlist and the playing track's playlist again", async () => {
    const store = makeStore();
    vi.mocked(downloadPlaylist).mockImplementation(async (_dbx, id) =>
      id === OTHER.meta.id ? OTHER : DEMOS
    );
    play(store, other, OTHER.meta.id);
    renderPanel(store);

    act(() => store.set(isAuthenticatedAtom, true));

    await waitFor(() => expect(downloadPlaylist).toHaveBeenCalledTimes(2));
    expect(vi.mocked(downloadPlaylist).mock.calls.map(([, id]) => id)).toEqual([
      DEMOS.meta.id,
      OTHER.meta.id,
    ]);
  });

  it("waits for the user to be known before it downloads", () => {
    const store = makeStore();
    store.set(currentUserAtom, null);
    store.set(isAuthenticatedAtom, true);
    renderPanel(store);

    expect(downloadPlaylist).not.toHaveBeenCalled();
  });
});

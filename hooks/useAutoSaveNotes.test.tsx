import { act, cleanup, renderHook } from "@testing-library/react";
import { atom, createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AUTO_SAVE_DELAY_MS,
  SEEN_SAVE_DELAY_MS,
  useAutoSaveNotes,
} from "@/hooks/useAutoSaveNotes";
import { NoteDraft, trackNotesStateAtom } from "@/state/trackNotes";

const { saved } = vi.hoisted(() => ({ saved: [] as string[] }));

// Records the saves, and clears the drafts and marks like a save that worked
vi.mock("@/state/trackNotes", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/trackNotes")>();
  return {
    ...original,
    saveTrackNotesAtom: atom(null, (_get, set, playlistId: string) => {
      saved.push(playlistId);
      set(original.trackNotesStateAtom(playlistId), (state) => ({
        ...state,
        drafts: {},
        seen: {},
      }));
    }),
  };
});

function renderAutoSave(playlistIds: string[]) {
  const store = createStore();
  const result = renderHook(() => useAutoSaveNotes(playlistIds), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  // An edit, the way the editor makes one. Empty text is an edit that goes
  // back to the saved text, which leaves no draft.
  const edit = (id: string, text: string) => {
    const draft: NoteDraft = { base: "", field: "note", text, trackId: "id:intro" };
    const drafts: Record<string, NoteDraft> = text ? { "id:intro:note": draft } : {};
    act(() => store.set(trackNotesStateAtom(id), (state) => ({ ...state, drafts })));
  };
  // A text the user saw, the way the editor marks one
  const see = (id: string, key: string) =>
    act(() =>
      store.set(trackNotesStateAtom(id), (state) => ({
        ...state,
        seen: { ...state.seen, [key]: "2026-12-01T10:00:00.000Z" },
      }))
    );
  return { ...result, edit, see, store };
}

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("useAutoSaveNotes", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    saved.length = 0;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("saves once the user stops typing for the delay", () => {
    const { edit } = renderAutoSave(["id:demos"]);

    edit("id:demos", "Saved, and");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS - 500));
    edit("id:demos", "Saved, and more");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS - 1));

    expect(saved).toEqual([]);

    act(() => vi.advanceTimersByTime(1));

    expect(saved).toEqual(["id:demos"]);
  });

  it("does not save when the text goes back to the saved text", () => {
    const { edit } = renderAutoSave(["id:demos"]);

    edit("id:demos", "Saved, and");
    edit("id:demos", "");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));

    expect(saved).toEqual([]);
  });

  it("does not wait again for a change that is not an edit", () => {
    const { edit, store } = renderAutoSave(["id:demos"]);

    edit("id:demos", "Saved, and");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS - 1));
    act(() =>
      store.set(trackNotesStateAtom("id:demos"), (state) => ({ ...state, isSaving: true }))
    );
    act(() => vi.advanceTimersByTime(1));

    expect(saved).toEqual(["id:demos"]);
  });

  it("saves each playlist on its own", () => {
    const { edit } = renderAutoSave(["id:demos", "id:other", ""]);

    edit("id:demos", "Demos edit");
    act(() => vi.advanceTimersByTime(1000));
    edit("id:other", "Other edit");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS - 1000));

    expect(saved).toEqual(["id:demos"]);

    act(() => vi.advanceTimersByTime(1000));

    expect(saved).toEqual(["id:demos", "id:other"]);
  });

  it("saves at once when the page is hidden", () => {
    const { edit } = renderAutoSave(["id:demos", "id:other"]);
    edit("id:demos", "Saved, and");

    setVisibility("hidden");

    expect(saved).toEqual(["id:demos"]);
    // The wait was cancelled, so there is no second save
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));
    expect(saved).toEqual(["id:demos"]);
  });

  it("does not save when the page shows again", () => {
    const { edit } = renderAutoSave(["id:demos"]);
    edit("id:demos", "Saved, and");

    setVisibility("visible");

    expect(saved).toEqual([]);
  });

  it("saves read marks 10 seconds after the first one", () => {
    const { see } = renderAutoSave(["id:demos"]);

    see("id:demos", "id:intro:note");
    act(() => vi.advanceTimersByTime(SEEN_SAVE_DELAY_MS - 1000));
    // A later mark does not restart the wait
    see("id:demos", "id:intro:lyrics");
    act(() => vi.advanceTimersByTime(999));

    expect(saved).toEqual([]);

    act(() => vi.advanceTimersByTime(1));

    expect(saved).toEqual(["id:demos"]);
  });

  it("saves read marks with an edit that saves first", () => {
    const { edit, see } = renderAutoSave(["id:demos"]);

    see("id:demos", "id:intro:note");
    edit("id:demos", "Louder.");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));

    expect(saved).toEqual(["id:demos"]);

    act(() => vi.advanceTimersByTime(SEEN_SAVE_DELAY_MS));

    expect(saved).toEqual(["id:demos"]);
  });

  it("waits for read marks again when an edit goes back to the saved text", () => {
    const { edit, see } = renderAutoSave(["id:demos"]);

    see("id:demos", "id:intro:note");
    edit("id:demos", "Louder.");
    edit("id:demos", "");
    act(() => vi.advanceTimersByTime(SEEN_SAVE_DELAY_MS - 1));

    expect(saved).toEqual([]);

    act(() => vi.advanceTimersByTime(1));

    expect(saved).toEqual(["id:demos"]);
  });

  it("saves read marks at once when the page is hidden", () => {
    const { see } = renderAutoSave(["id:demos"]);
    see("id:demos", "id:intro:note");

    setVisibility("hidden");

    expect(saved).toEqual(["id:demos"]);
  });

  it("stops saving once it is removed", () => {
    const { edit, unmount } = renderAutoSave(["id:demos"]);
    edit("id:demos", "Saved, and");

    unmount();
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));
    setVisibility("hidden");

    expect(saved).toEqual([]);
  });
});

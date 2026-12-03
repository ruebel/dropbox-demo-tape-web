import { act, cleanup, renderHook } from "@testing-library/react";
import { atom, createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AUTO_SAVE_DELAY_MS, useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { notesStateAtom, NotesState } from "@/state/notes";

const { saved } = vi.hoisted(() => ({ saved: [] as string[] }));

// Records the saves, and marks the notes saved like a save that worked
vi.mock("@/state/notes", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/notes")>();
  return {
    ...original,
    saveNotesAtom: atom(null, (get, set, playlistId: string) => {
      saved.push(playlistId);
      const stateAtom = original.notesStateAtom(playlistId);
      set(stateAtom, { ...get(stateAtom), savedText: get(stateAtom).text });
    }),
  };
});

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

function renderAutoSave(playlistIds: string[]) {
  const store = createStore();
  for (const id of ["id:demos", "id:other"]) {
    store.set(notesStateAtom(id), readyState("Saved"));
  }
  const result = renderHook(() => useAutoSaveNotes(playlistIds), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  // An edit, the way the editor makes one
  const edit = (id: string, text: string) =>
    act(() => store.set(notesStateAtom(id), (state) => ({ ...state, text })));
  return { ...result, edit, store };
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
    edit("id:demos", "Saved");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));

    expect(saved).toEqual([]);
  });

  it("does not wait again for a change that is not an edit", () => {
    const { edit, store } = renderAutoSave(["id:demos"]);

    edit("id:demos", "Saved, and");
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS - 1));
    act(() =>
      store.set(notesStateAtom("id:demos"), (state) => ({ ...state, isSaving: true }))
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

  it("stops saving once it is removed", () => {
    const { edit, unmount } = renderAutoSave(["id:demos"]);
    edit("id:demos", "Saved, and");

    unmount();
    act(() => vi.advanceTimersByTime(AUTO_SAVE_DELAY_MS));
    setVisibility("hidden");

    expect(saved).toEqual([]);
  });
});

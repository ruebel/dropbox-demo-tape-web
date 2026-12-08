import { createStore } from "jotai";
import { beforeEach, describe, expect, it } from "vitest";

import { notesSettingsAtom } from "@/state/notes";

beforeEach(() => {
  localStorage.clear();
});

describe("notesSettingsAtom", () => {
  it("has defaults before anything is set", () => {
    expect(createStore().get(notesSettingsAtom)).toEqual({
      editorMode: "preview",
      isPanelOpen: true,
      panelWidth: 380,
      trackMode: "note",
    });
  });

  it("keeps a change in the local cache", () => {
    const store = createStore();

    store.set(notesSettingsAtom, { trackMode: "lyrics" });

    expect(store.get(notesSettingsAtom).trackMode).toBe("lyrics");
    expect(JSON.parse(localStorage.getItem("dt") as string).notesSettings).toEqual({
      trackMode: "lyrics",
    });
  });
});

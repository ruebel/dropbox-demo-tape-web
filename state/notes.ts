import { rootStorageAtom } from "@/state/dropbox";
import { NotesSettings } from "@/utils/types";
import { atom } from "jotai";

export const DEFAULT_PANEL_WIDTH = 380;

const DEFAULT_SETTINGS: NotesSettings = {
  editorMode: "preview",
  isPanelOpen: true,
  panelWidth: DEFAULT_PANEL_WIDTH,
  trackMode: "note",
};

/**
 * The side panel's settings, kept in the local cache so they stay after a
 * reload
 */
export const notesSettingsAtom = atom(
  (get) => ({ ...DEFAULT_SETTINGS, ...get(rootStorageAtom)?.notesSettings }),
  (get, set, update: Partial<NotesSettings>) => {
    const root = get(rootStorageAtom);
    set(rootStorageAtom, {
      ...root,
      notesSettings: { ...root?.notesSettings, ...update },
    });
  }
);

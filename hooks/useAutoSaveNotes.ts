import { hasUnsavedNotes, notesStateAtom, saveNotesAtom } from "@/state/notes";
import { useStore } from "jotai";
import { useEffect } from "react";

// How long after the last edit the notes save
export const AUTO_SAVE_DELAY_MS = 2000;

/**
 * Saves the notes of these playlists while the user types: 2 seconds after
 * the last edit, and at once when the page is hidden, such as when the user
 * switches tabs or a phone locks. A phone browser can close a hidden page
 * without warning.
 */
export function useAutoSaveNotes(playlistIds: string[]) {
  const store = useStore();
  const key = [...new Set(playlistIds.filter(Boolean))].join("\n");

  useEffect(() => {
    const ids = key ? key.split("\n") : [];
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    function save(id: string) {
      clearTimeout(timers.get(id));
      timers.delete(id);
      if (hasUnsavedNotes(store.get(notesStateAtom(id)))) {
        void store.set(saveNotesAtom, id);
      }
    }

    // Reading the state outside React keeps a keystroke from re-rendering
    const unsubscribes = ids.map((id) => {
      const stateAtom = notesStateAtom(id);
      let text = store.get(stateAtom).text;

      return store.sub(stateAtom, () => {
        const state = store.get(stateAtom);
        // Only an edit restarts the wait, not a change such as a save starting
        if (state.text === text) return;
        text = state.text;

        clearTimeout(timers.get(id));
        timers.delete(id);
        if (hasUnsavedNotes(state)) {
          timers.set(id, setTimeout(() => save(id), AUTO_SAVE_DELAY_MS));
        }
      });
    });

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") ids.forEach(save);
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      timers.forEach((timer) => clearTimeout(timer));
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [key, store]);
}

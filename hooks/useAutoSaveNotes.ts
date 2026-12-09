import {
  hasUnsavedSeenMarks,
  hasUnsavedTrackNotes,
  saveTrackNotesAtom,
  trackNotesStateAtom,
} from "@/state/trackNotes";
import { useStore } from "jotai";
import { useEffect } from "react";

// How long after the last edit the notes save
export const AUTO_SAVE_DELAY_MS = 2000;

// How long read marks wait for more marks, or for an edit to save with.
// Each save rewrites the shared playlist file, so reads save less often.
export const SEEN_SAVE_DELAY_MS = 10_000;

/**
 * Saves the notes of these playlists while the user types: 2 seconds after
 * the last edit, and at once when the page is hidden, such as when the user
 * switches tabs or a phone locks. A phone browser can close a hidden page
 * without warning. Saves read marks with the edits, or 10 seconds after the
 * first one when there is no edit.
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
      const state = store.get(trackNotesStateAtom(id));
      if (hasUnsavedTrackNotes(state) || hasUnsavedSeenMarks(state)) {
        void store.set(saveTrackNotesAtom, id);
      }
    }

    // Reading the state outside React keeps a keystroke from re-rendering
    const unsubscribes = ids.map((id) => {
      const stateAtom = trackNotesStateAtom(id);
      let { drafts, seen } = store.get(stateAtom);

      return store.sub(stateAtom, () => {
        const state = store.get(stateAtom);
        // A change such as a save starting does not change the wait
        const hasNewDrafts = state.drafts !== drafts;
        const hasNewMarks = state.seen !== seen;
        drafts = state.drafts;
        seen = state.seen;

        // Each edit restarts the wait
        if (hasNewDrafts) {
          clearTimeout(timers.get(id));
          timers.delete(id);
          if (hasUnsavedTrackNotes(state)) {
            timers.set(id, setTimeout(() => save(id), AUTO_SAVE_DELAY_MS));
            return;
          }
        }

        // A mark waits for the save that is coming, or starts its own wait
        if ((hasNewDrafts || hasNewMarks) && !timers.has(id) && hasUnsavedSeenMarks(state)) {
          timers.set(id, setTimeout(() => save(id), SEEN_SAVE_DELAY_MS));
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

import { hasUnsavedTrackNotes, trackNotesStateAtom } from "@/state/trackNotes";
import { atom, useAtomValue } from "jotai";
import { useEffect, useMemo } from "react";

/**
 * Asks the browser to warn the user before they close or reload the page
 * while notes of these playlists are not saved yet
 */
export function useWarnUnsavedNotes(playlistIds: string[]) {
  const key = playlistIds.join("\n");
  const isUnsavedAtom = useMemo(
    () =>
      atom((get) =>
        key
          .split("\n")
          .filter(Boolean)
          .some((id) => {
            const state = get(trackNotesStateAtom(id));
            return hasUnsavedTrackNotes(state) || state.isSaving;
          })
      ),
    [key]
  );
  const isUnsaved = useAtomValue(isUnsavedAtom);

  useEffect(() => {
    if (!isUnsaved) return;

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }

    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isUnsaved]);
}

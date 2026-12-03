import { isAuthenticatedAtom } from "@/state/dropbox";
import { loadNotesAtom, notesStateAtom } from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useEffect } from "react";

type LoadNotesOptions = {
  // Skips the download when the notes are already loaded or loading
  onlyIfNotLoaded?: boolean;
};

/**
 * Downloads a playlist's notes file when the component mounts, and again
 * when the playlist changes. Waits for the playlist to be in the cache.
 * Does nothing without a playlist id.
 */
export function useLoadNotes(
  playlistId: string | null,
  { onlyIfNotLoaded = false }: LoadNotesOptions = {}
) {
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);
  const hasPlaylist = !!useAtomValue(playlistAtom(playlistId));
  const loadNotes = useSetAtom(loadNotesAtom);
  const store = useStore();

  useEffect(() => {
    if (!playlistId || !isAuthenticated || !hasPlaylist) return;
    if (onlyIfNotLoaded) {
      const { status } = store.get(notesStateAtom(playlistId));
      if (status === "ready" || status === "loading") return;
    }

    loadNotes(playlistId);
  }, [hasPlaylist, isAuthenticated, loadNotes, onlyIfNotLoaded, playlistId, store]);
}

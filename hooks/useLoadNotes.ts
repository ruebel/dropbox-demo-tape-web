import { isAuthenticatedAtom } from "@/state/dropbox";
import { loadNotesAtom } from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";

/**
 * Downloads a playlist's notes file when the component mounts, and again
 * when the playlist changes. Waits for the playlist to be in the cache.
 * Does nothing without a playlist id.
 */
export function useLoadNotes(playlistId: string | null) {
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);
  const hasPlaylist = !!useAtomValue(playlistAtom(playlistId));
  const loadNotes = useSetAtom(loadNotesAtom);

  useEffect(() => {
    if (!playlistId || !isAuthenticated || !hasPlaylist) return;

    loadNotes(playlistId);
  }, [hasPlaylist, isAuthenticated, loadNotes, playlistId]);
}

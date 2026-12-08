import { isAuthenticatedAtom } from "@/state/dropbox";
import { playlistAtom } from "@/state/playlists";
import { refreshTrackNotesAtom } from "@/state/trackNotes";
import { currentUserAtom } from "@/state/users";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";

/**
 * Downloads a playlist again when the component mounts, and when the
 * playlist changes, to show notes someone else saved since the last sync.
 * Waits for the playlist to be in the cache and for the user to be known,
 * because moving an old notes file into the playlist saves the user's id.
 * Does nothing without a playlist id.
 */
export function useRefreshTrackNotes(playlistId: string | null) {
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);
  const hasPlaylist = !!useAtomValue(playlistAtom(playlistId));
  const hasUser = !!useAtomValue(currentUserAtom);
  const refresh = useSetAtom(refreshTrackNotesAtom);

  useEffect(() => {
    if (!playlistId || !isAuthenticated || !hasPlaylist || !hasUser) return;

    void refresh(playlistId);
  }, [hasPlaylist, hasUser, isAuthenticated, playlistId, refresh]);
}

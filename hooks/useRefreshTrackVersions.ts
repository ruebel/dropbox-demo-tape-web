import { isAuthenticatedAtom } from "@/state/dropbox";
import { playlistAtom } from "@/state/playlists";
import { refreshTrackVersionsAtom } from "@/state/trackVersions";
import { currentUserAtom } from "@/state/users";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";

/**
 * Brings a playlist's track versions up to date when the component mounts
 * (see refreshTrackVersionsAtom). Waits for the playlist to be in the cache
 * and for the user to be known, because the user's `heardBy` record is
 * saved by their id.
 */
export function useRefreshTrackVersions(playlistId: string) {
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);
  const hasPlaylist = !!useAtomValue(playlistAtom(playlistId));
  const hasUser = !!useAtomValue(currentUserAtom);
  const refresh = useSetAtom(refreshTrackVersionsAtom);

  useEffect(() => {
    if (!isAuthenticated || !hasPlaylist || !hasUser) return;

    void refresh(playlistId);
  }, [hasPlaylist, hasUser, isAuthenticated, playlistId, refresh]);
}

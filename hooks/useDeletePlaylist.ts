import { deleteNotes } from "@/services/notes";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistsAtom } from "@/state/playlists";
import { isDeleteNotFoundError, isTransientError } from "@/utils/error";
import { Playlist } from "@/utils/types";
import { useAtom, useAtomValue } from "jotai";
import { useState } from "react";

/**
 * The message to show when a playlist could not be deleted
 */
export function getDeletePlaylistErrorMessage(error: unknown) {
  return isTransientError(error)
    ? "Couldn't delete this playlist. Check your connection and try again."
    : "Dropbox couldn't delete this playlist.";
}

export function useDeletePlaylist() {
  const [isLoading, setIsLoading] = useState(false);
  // The error from the last delete, cleared when the next one starts
  const [error, setError] = useState<unknown>(null);
  const dbx = useAtomValue(dbxAtom);
  const [playlists, saveLocalPlaylists] = useAtom(playlistsAtom);

  /**
   * Deletes the playlist file and its notes file. Returns false when the
   * playlist could not be deleted, which leaves it in the list and sets the
   * error message.
   */
  async function onDeletePlaylist(playlist: Playlist) {
    setIsLoading(true);
    setError(null);

    try {
      try {
        await dbx.filesDelete({ path: playlist.meta.path_lower as string });
      } catch (deleteError) {
        // Already deleted somewhere else, so it only needs to leave the list
        if (!isDeleteNotFoundError(deleteError)) throw deleteError;
      }

      // The notes file goes with the playlist. Only the linked file, because a
      // file at the default path that was never linked can be the user's own.
      // A failure leaves an extra file, so it is only logged.
      const notesId = playlist.data.notes?.id;
      if (notesId) {
        try {
          await deleteNotes(dbx, notesId);
        } catch (notesError) {
          logError(notesError as Error);
        }
      }

      // delete playlist locally
      const updatedPlaylists = playlists.filter(
        (p) => p.meta.id !== playlist.meta.id
      );

      await saveLocalPlaylists(updatedPlaylists);
      return true;
    } catch (deleteError) {
      logError(deleteError as Error);
      setError(deleteError);
      return false;
    } finally {
      setIsLoading(false);
    }
  }

  return {
    errorMessage: error === null ? null : getDeletePlaylistErrorMessage(error),
    isLoading,
    onDeletePlaylist,
  };
}

import { playlistsAtom } from "@/state/playlists";
import { unreadFieldsAtom } from "@/state/trackNotes";
import { unheardTracksAtom } from "@/state/trackVersions";
import { atom } from "jotai";

/**
 * The ids of the cached playlists with a track or a note that someone else
 * changed since the user last played or saw it. Uses only the cached
 * playlists, so a new upload shows here once someone's open of the playlist
 * saved it.
 */
export const playlistsWithChangesAtom = atom((get) => {
  const ids = new Set<string>();
  for (const { meta } of get(playlistsAtom)) {
    const hasChanges =
      get(unheardTracksAtom(meta.id)).size > 0 || get(unreadFieldsAtom(meta.id)).size > 0;
    if (hasChanges) ids.add(meta.id);
  }
  return ids;
});

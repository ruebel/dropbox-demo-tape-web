import { getFolderMembers } from "@/services/sharing";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistAtom } from "@/state/playlists";
import { usersAtom } from "@/state/users";
import { isMissingScopeError } from "@/utils/error";
import { getPlaylistPeopleIds, mergePeople } from "@/utils/people";
import { Person, Playlist } from "@/utils/types";
import { atom } from "jotai";
import { atomFamily } from "jotai-family";

/*
 * The people who can be tagged in a playlist's notes: the members of the
 * shared folder the playlist is in, and the people who already worked on the
 * playlist. The members need the "sharing.read" scope. Without it, or when
 * the request fails, the list has only the people who worked on the
 * playlist.
 */

// The members of each shared folder, by its id. Null while they load or when
// the request failed. Kept in memory only, and asked for once per session.
const folderMembersAtom = atom<Record<string, Person[] | null>>({});

export function getSharedFolderId(playlist: Playlist | null) {
  return playlist?.meta.sharing_info?.parent_shared_folder_id;
}

/**
 * Loads the members of a shared folder, once. A failed request is not
 * asked again, so a token without the "sharing.read" scope makes one
 * request per session. That failure is expected, so it is not logged.
 */
export const loadFolderMembersAtom = atom(
  null,
  async (get, set, sharedFolderId: string) => {
    if (sharedFolderId in get(folderMembersAtom)) return;
    set(folderMembersAtom, (all) => ({ ...all, [sharedFolderId]: null }));

    try {
      const members = await getFolderMembers(get(dbxAtom), sharedFolderId);
      set(folderMembersAtom, (all) => ({ ...all, [sharedFolderId]: members }));
    } catch (error) {
      if (!isMissingScopeError(error)) logError(error as Error);
    }
  }
);

/**
 * The account ids of the people who worked on the playlist, for loading
 * their names
 */
export const playlistPeopleIdsAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const playlist = get(playlistAtom(playlistId));
    return playlist ? getPlaylistPeopleIds(playlist) : [];
  })
);

/**
 * The people the "@" menu lists for the playlist's notes, sorted by name
 */
export const playlistPeopleAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const sharedFolderId = getSharedFolderId(get(playlistAtom(playlistId)));
    const members = (sharedFolderId && get(folderMembersAtom)[sharedFolderId]) || [];
    return mergePeople(members, get(playlistPeopleIdsAtom(playlistId)), get(usersAtom) ?? {});
  })
);

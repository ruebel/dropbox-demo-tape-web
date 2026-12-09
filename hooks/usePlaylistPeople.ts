import { logError } from "@/hooks/useErrorTracking";
import {
  getSharedFolderId,
  loadFolderMembersAtom,
  playlistPeopleAtom,
  playlistPeopleIdsAtom,
} from "@/state/people";
import { playlistAtom } from "@/state/playlists";
import { getUnknownUsersAtom } from "@/state/users";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";

/**
 * The people who can be tagged in the playlist's notes. Loads the shared
 * folder's members and the names of the people who worked on the playlist.
 */
export function usePlaylistPeople(playlistId: string) {
  const sharedFolderId = getSharedFolderId(useAtomValue(playlistAtom(playlistId)));
  const loadFolderMembers = useSetAtom(loadFolderMembersAtom);
  const fetchUsers = useSetAtom(getUnknownUsersAtom);
  // One string, so a new list with the same ids does not fetch again
  const ids = [...useAtomValue(playlistPeopleIdsAtom(playlistId))].sort().join("\n");

  useEffect(() => {
    if (sharedFolderId) void loadFolderMembers(sharedFolderId);
  }, [loadFolderMembers, sharedFolderId]);

  useEffect(() => {
    if (!ids) return;
    fetchUsers(ids.split("\n")).catch((error: unknown) => logError(error as Error));
  }, [fetchUsers, ids]);

  return useAtomValue(playlistPeopleAtom(playlistId));
}

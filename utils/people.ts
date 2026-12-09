import { getModifiedBy } from "@/utils/file";
import { Person, Playlist, UserMap } from "@/utils/types";

/**
 * The account ids of the people who worked on a playlist: who last changed
 * its file or a track file, who wrote its notes, and who read them. The
 * "@" menu lists them when the shared folder's members are not known.
 */
export function getPlaylistPeopleIds({ data, meta }: Playlist): string[] {
  const ids = [
    getModifiedBy(meta),
    ...data.tracks.map((track) => track.modifiedBy || getModifiedBy(track)),
    ...Object.values(data.trackNotes ?? {}).flatMap((notes) =>
      Object.values(notes).map((entry) => entry.updatedBy)
    ),
    ...Object.keys(data.readBy ?? {}),
  ];
  return [...new Set(ids)].filter(Boolean);
}

/**
 * The people to list in the "@" menu: the shared folder's members, then the
 * people in `ids` with a known name. Each person once, sorted by name.
 */
export function mergePeople(members: Person[], ids: string[], users: UserMap): Person[] {
  const people = new Map(members.map((person) => [person.accountId, person]));

  for (const id of ids) {
    const name = users[id]?.name.display_name;
    if (name && !people.has(id)) people.set(id, { accountId: id, name });
  }

  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

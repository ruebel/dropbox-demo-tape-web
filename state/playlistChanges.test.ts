import { users } from "dropbox";
import { createStore } from "jotai";
import { describe, expect, it } from "vitest";

import { playlistsWithChangesAtom } from "@/state/playlistChanges";
import { playlistsAtom } from "@/state/playlists";
import { currentUserAtom } from "@/state/users";
import { Playlist, PlaylistData, PlaylistTrack } from "@/utils/types";

const ME = "dbid:me";
const BAND = "dbid:band";
const song = { id: "id:song", modifiedBy: BAND, name: "Song.mp3", rev: "2" } as PlaylistTrack;

function makePlaylist(id: string, data: Partial<PlaylistData>): Playlist {
  return {
    data: { artist: "Band", title: id, tracks: [song], ...data },
    meta: { id, path_lower: `/band/${id}.mix` },
  } as unknown as Playlist;
}

// Someone else uploaded a new version of the song
const tracks = makePlaylist("id:tracks", { heardBy: { [ME]: { [song.id]: "1" } } });
// Someone else changed the song's note
const notes = makePlaylist("id:notes", {
  heardBy: { [ME]: { [song.id]: "2" } },
  readBy: { [ME]: {} },
  trackNotes: { [song.id]: { note: { text: "Louder.", updatedAt: "t1", updatedBy: BAND } } },
});
const quiet = makePlaylist("id:quiet", { heardBy: { [ME]: { [song.id]: "2" } } });

describe("playlistsWithChangesAtom", () => {
  it("has the playlists with an unheard track or an unread note", () => {
    const store = createStore();
    store.set(playlistsAtom, [tracks, notes, quiet]);
    store.set(currentUserAtom, { account_id: ME } as users.FullAccount);

    expect(store.get(playlistsWithChangesAtom)).toEqual(new Set(["id:tracks", "id:notes"]));
  });

  it("is empty before the user is known", () => {
    const store = createStore();
    store.set(playlistsAtom, [tracks, notes]);

    expect(store.get(playlistsWithChangesAtom).size).toBe(0);
  });
});

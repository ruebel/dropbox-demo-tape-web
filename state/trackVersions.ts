import { getTracksMetadata } from "@/services/track";
import { logError } from "@/hooks/useErrorTracking";
import { dbxAtom } from "@/state/dropbox";
import { playlistAtom, updatePlaylistAtom } from "@/state/playlists";
import { currentUserAtom } from "@/state/users";
import { applyTrackMetas, updateTrackMeta } from "@/utils/file";
import { replaceItemAtIndex } from "@/utils/list";
import { moveTrackNotes } from "@/utils/playlistNotes";
import {
  applyHeardMarks,
  getUnheardTracks,
  UnheardKind,
  withHeardBaseline,
} from "@/utils/trackVersions";
import { FileMeta, Playlist, PlaylistData } from "@/utils/types";
import { atom, Getter, Setter } from "jotai";
import { atomFamily } from "jotai-family";

/*
 * Tracks that someone else added, or uploaded a new version of, since the
 * user last played them (see utils/trackVersions.ts). A play saves the
 * version the user heard at once, in the same save as the file's metadata.
 */

/**
 * The kind of each track that is new or updated for the user, by track id.
 * Empty before the user is known.
 */
export const unheardTracksAtom = atomFamily((playlistId: string) =>
  atom((get) => {
    const data = get(playlistAtom(playlistId))?.data;
    const accountId = get(currentUserAtom)?.account_id;
    if (!data || !accountId) return new Map<string, UnheardKind>();
    return getUnheardTracks(data, accountId);
  })
);

// The refresh running for each playlist. Each store gets its own map.
const refreshesAtom = atom(() => new Map<string, Promise<void>>());

/**
 * Brings a playlist's track versions up to date when it opens. A playlist
 * without a folder gets the current metadata of each track's file, because
 * otherwise only a play of the track would show a new version. A folder
 * playlist's sync does this already. A user without a `heardBy` record gets
 * one with every track heard, so only later versions show as new. Both go
 * in one save. A refresh that is already running is not started again.
 * Never throws: a failed metadata request is logged and the record is still
 * saved.
 */
export const refreshTrackVersionsAtom = atom(null, (get, set, playlistId: string) => {
  const refreshes = get(refreshesAtom);
  const running = refreshes.get(playlistId);
  if (running) return running;

  const refresh = refreshNow(get, set, playlistId)
    .catch((error) => logError(error as Error))
    .finally(() => refreshes.delete(playlistId));

  refreshes.set(playlistId, refresh);
  return refresh;
});

async function refreshNow(get: Getter, set: Setter, playlistId: string) {
  const playlist = get(playlistAtom(playlistId));
  const accountId = get(currentUserAtom)?.account_id;
  if (!playlist || !accountId) return;

  const metas = playlist.data.folder
    ? new Map<string, FileMeta>()
    : await getTracksMetadata(get(dbxAtom), playlist.data.tracks).catch((error) => {
        logError(error as Error);
        return new Map<string, FileMeta>();
      });

  await set(updatePlaylistAtom, {
    playlistId,
    update: (latest) => {
      // The playlist can get a folder while the metadata loads
      const tracks = latest.data.folder ? undefined : applyTrackMetas(latest.data.tracks, metas);
      const data = tracks ? { ...latest.data, tracks } : latest.data;
      return withPlaylistData(latest, withHeardBaseline(data, accountId) ?? (tracks && data));
    },
  });
}

function withPlaylistData(playlist: Playlist, data: PlaylistData | undefined) {
  return data && { ...playlist, data };
}

type TrackLoad = {
  // The file's metadata from the load
  meta: FileMeta;
  playlistId: string;
  trackId: string;
};

/**
 * Saves what a track's load found, in one save: the file's current
 * metadata (see updateTrackMeta), and that the user heard this version.
 * The track's id changes to the file's id when they differ, and its notes
 * and everyone's read marks move with it. Never throws: a failed save is
 * logged.
 */
export const saveTrackLoadAtom = atom(
  null,
  async (get, set, { meta, playlistId, trackId }: TrackLoad) => {
    const accountId = get(currentUserAtom)?.account_id;

    try {
      await set(updatePlaylistAtom, {
        playlistId,
        update: (latest) => {
          const tracks = latest.data.tracks;
          const index = tracks.findIndex((t) => t.id === trackId);
          if (index === -1) return undefined;

          const updated = updateTrackMeta(tracks[index], meta);
          const track = updated ?? tracks[index];
          const withTrack = updated
            ? { ...latest.data, tracks: replaceItemAtIndex(tracks, index, updated) }
            : latest.data;
          const data = moveTrackNotes(withTrack, trackId, track.id) ?? withTrack;
          const marked =
            accountId && track.rev
              ? applyHeardMarks(data, accountId, { [track.id]: track.rev })
              : undefined;

          return withPlaylistData(latest, marked ?? (updated && data));
        },
      });
    } catch (error) {
      logError(error as Error);
    }
  }
);

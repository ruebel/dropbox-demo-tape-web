import { formatDay } from "@/utils/noteChanges";
import { isSameMarks } from "@/utils/playlistNotes";
import { PlaylistData, PlaylistTrack } from "@/utils/types";

/*
 * `heardBy` in a playlist's .mix file records which version (`rev`) of each
 * track each person last played, so the app can show tracks that someone
 * else added or uploaded a new version of since.
 */

// The `rev` of each track the person heard, by track id
export type HeardMarks = Record<string, string>;

// Why a track shows as unheard: the person never played it, or they played
// an older version
export type UnheardKind = "new" | "updated";

/**
 * Whether the track is new or updated for the person, or null when it is
 * neither. A person without a `heardBy` record has nothing unheard: they
 * have not opened the playlist since the app started to record plays. A
 * file the person uploaded last, or one without an uploader (outside a
 * shared folder), is never unheard.
 */
export function getUnheardKind(
  data: PlaylistData,
  accountId: string,
  track: PlaylistTrack
): UnheardKind | null {
  const heard = data.heardBy?.[accountId];
  if (!heard || !track.rev || !track.modifiedBy || track.modifiedBy === accountId) {
    return null;
  }

  const rev = heard[track.id];
  if (rev === undefined) return "new";
  return rev === track.rev ? null : "updated";
}

/**
 * Says why a track is unheard, with who uploaded its file and when: "New
 * track uploaded by Sam Lee on Dec 9" or "New version updated by Sam Lee on
 * Dec 9". The app does not know who added a track, so a new track names its
 * uploader too. A person without a known name is "someone".
 */
export function describeUnheard(
  kind: UnheardKind,
  uploaderName: string | undefined,
  uploadedAt: string,
  now = new Date()
) {
  const name = uploaderName ?? "someone";
  const day = formatDay(new Date(uploadedAt), now);
  return kind === "new"
    ? `New track uploaded by ${name} on ${day}`
    : `New version updated by ${name} on ${day}`;
}

/**
 * The kind of each unheard track, by track id. Tracks that are not unheard
 * are not in the map.
 */
export function getUnheardTracks(data: PlaylistData, accountId: string) {
  const unheard = new Map<string, UnheardKind>();
  for (const track of data.tracks) {
    const kind = getUnheardKind(data, accountId, track);
    if (kind) unheard.set(track.id, kind);
  }
  return unheard;
}

/**
 * Marks every track as heard at its current version, for a person's first
 * `heardBy` record
 */
function getBaseline(data: PlaylistData): HeardMarks {
  const heard: HeardMarks = {};
  for (const track of data.tracks) {
    if (track.rev) heard[track.id] = track.rev;
  }
  return heard;
}

/**
 * Records in `heardBy` that the person heard tracks. Each mark holds the
 * `rev` the track had when it played, so a mark for a track that changed
 * since is dropped: the newer version is still unheard. Drops the person's
 * marks for tracks that left the playlist. A person without a record first
 * gets one with every current track marked heard (see getUnheardKind).
 * Returns undefined when nothing changed.
 */
export function applyHeardMarks(
  data: PlaylistData,
  accountId: string,
  marks: HeardMarks
): PlaylistData | undefined {
  const current = data.heardBy?.[accountId];
  const revs = new Map(data.tracks.map((track) => [track.id, track.rev]));
  const next: HeardMarks = {};

  for (const [trackId, rev] of Object.entries(current ?? getBaseline(data))) {
    if (revs.has(trackId)) next[trackId] = rev;
  }
  for (const [trackId, rev] of Object.entries(marks)) {
    if (revs.get(trackId) === rev) next[trackId] = rev;
  }

  if (current && isSameMarks(current, next)) return undefined;

  return { ...data, heardBy: { ...data.heardBy, [accountId]: next } };
}

/**
 * Marks the tracks that the person's edit added as heard by them, at their
 * current version, so the person does not see their own additions as new.
 * The added tracks are the ones `next` has and `previous` does not. Returns
 * `next` as it is when the edit added none, or before the person is known.
 */
export function markAddedTracksHeard(
  previous: PlaylistData,
  next: PlaylistData,
  accountId: string | undefined
): PlaylistData {
  if (!accountId) return next;

  const previousIds = new Set(previous.tracks.map((track) => track.id));
  const marks: HeardMarks = {};
  for (const track of next.tracks) {
    if (!previousIds.has(track.id) && track.rev) marks[track.id] = track.rev;
  }
  if (Object.keys(marks).length === 0) return next;

  return applyHeardMarks(next, accountId, marks) ?? next;
}

/**
 * Gives the person a `heardBy` record with every current track marked
 * heard, when they have none. Returns undefined when they have one.
 */
export function withHeardBaseline(data: PlaylistData, accountId: string) {
  if (data.heardBy?.[accountId]) return undefined;
  return applyHeardMarks(data, accountId, {});
}

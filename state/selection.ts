import { playingPlaylistIdAtom, playingTrackIdAtom } from "@/state/audio";
import { playlistAtom } from "@/state/playlists";
import { atom, Getter } from "jotai";

/*
 * On a desktop, one click on a track selects it, and the notes panel shows
 * the selected track. Without a selection, the panel shows the playing
 * track and follows playback. A selection stays while playback moves on,
 * so the panel does not move away from a text the user reads or types. It
 * clears when playback reaches the selected track, so the panel follows
 * playback again from there.
 */

export type TrackKey = { playlistId: string; trackId: string };

function isSameTrack(a: TrackKey | null, b: TrackKey | null) {
  return !!a && !!b && a.playlistId === b.playlistId && a.trackId === b.trackId;
}

function getPlayingTrack(get: Getter): TrackKey | null {
  const trackId = get(playingTrackIdAtom);
  return trackId ? { playlistId: get(playingPlaylistIdAtom), trackId } : null;
}

const selectionAtom = atom<TrackKey | null>(null);

/**
 * The selected track, or null. Selecting the playing track clears the
 * selection, because the panel already shows it and should follow playback.
 */
export const selectedTrackAtom = atom(
  (get) => get(selectionAtom),
  (get, set, track: TrackKey | null) => {
    set(selectionAtom, isSameTrack(track, getPlayingTrack(get)) ? null : track);
  }
);

/**
 * Tells the selection that a track starts playing. Clears the selection
 * when it is that track.
 */
export const trackStartsAtom = atom(null, (get, set, track: TrackKey) => {
  if (isSameTrack(get(selectionAtom), track)) set(selectionAtom, null);
});

/**
 * The track the notes panel shows: the selected track while it is still in
 * its playlist, or else the playing track. Null when neither is set.
 */
export const shownTrackAtom = atom((get): TrackKey | null => {
  const selected = get(selectionAtom);
  const tracks = selected && get(playlistAtom(selected.playlistId))?.data.tracks;
  if (selected && tracks?.some((track) => track.id === selected.trackId)) {
    return selected;
  }
  return getPlayingTrack(get);
});

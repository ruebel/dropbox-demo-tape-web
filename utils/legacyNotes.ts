import { NoteAuthor } from "@/utils/playlistNotes";
import { matchTrackSections, parseNotes, TrackRef } from "@/utils/trackNotes";
import { PlaylistData, TrackNotes } from "@/utils/types";

/**
 * Reads each track's note and lyrics from an old markdown notes file (see
 * utils/trackNotes.ts), as entries by track id. A section belongs to a
 * track by its track comment, or by its heading for a track without one.
 * A section whose track comment names a track that is no longer in the
 * playlist keeps its notes under that id, so they come back with the
 * track. Text outside track sections is not read. Every entry gets the
 * author, which is the last person to change the file.
 */
export function readLegacyNotes(
  text: string,
  tracks: TrackRef[],
  { accountId, now }: NoteAuthor
): Record<string, TrackNotes> {
  const doc = parseNotes(text);
  const sectionByTrack = matchTrackSections(doc, tracks);
  const claimed = new Set(sectionByTrack.values());

  doc.sections.forEach((section, index) => {
    const { level, trackId } = section;
    if (level === 2 && trackId && !claimed.has(index) && !sectionByTrack.has(trackId)) {
      sectionByTrack.set(trackId, index);
      claimed.add(index);
    }
  });

  const result: Record<string, TrackNotes> = {};
  sectionByTrack.forEach((index, trackId) => {
    const notes: TrackNotes = {};
    for (const field of ["note", "lyrics"] as const) {
      const value = doc.sections[index][field];
      if (value.trim()) {
        notes[field] = { text: value, updatedAt: now, updatedBy: accountId };
      }
    }
    if (Object.keys(notes).length) result[trackId] = notes;
  });

  return result;
}

/**
 * Moves the notes of an old markdown notes file into the playlist and
 * drops the link to the file. An entry the playlist already has is newer,
 * so it stays.
 */
export function applyLegacyNotes(
  data: PlaylistData,
  text: string,
  author: NoteAuthor
): PlaylistData {
  const legacy = readLegacyNotes(text, data.tracks, author);
  const trackNotes = { ...data.trackNotes };
  for (const [trackId, notes] of Object.entries(legacy)) {
    trackNotes[trackId] = { ...notes, ...trackNotes[trackId] };
  }

  const { notes: _link, ...rest } = data;
  return { ...rest, trackNotes };
}

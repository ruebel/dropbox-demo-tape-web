import { NoteEditor } from "@/components/NoteEditor/NoteEditor";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { useAudio } from "@/hooks/useAudio";
import { playingPlaylistIdAtom } from "@/state/audio";
import {
  editTrackNotesAtom,
  notesSettingsAtom,
  notesStateAtom,
  saveNotesAtom,
  trackNotesAtom,
} from "@/state/notes";
import { removeExtension } from "@/utils/file";
import { NotesTrackMode } from "@/utils/types";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { NotesStatus } from "./NotesStatus";
import { SaveStatus } from "./SaveStatus";
import styles from "./notesPanel.module.css";

const TRACK_MODES: { label: string; value: NotesTrackMode }[] = [
  { label: "Notes", value: "note" },
  { label: "Lyrics", value: "lyrics" },
];

/**
 * The Track tab: the playing track's note or lyrics. The playing track can
 * come from another playlist than the page. Saves when the editor loses
 * focus, and when the playing track changes.
 */
export function TrackNotes() {
  const { playlist, track } = useAudio();
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const state = useAtomValue(notesStateAtom(playingPlaylistId));
  const trackNotes = useAtomValue(trackNotesAtom(playingPlaylistId));
  const [settings, setSettings] = useAtom(notesSettingsAtom);
  const editTrackNotes = useSetAtom(editTrackNotesAtom);
  const save = useSetAtom(saveNotesAtom);
  const trackId = track?.id;

  // The next track can start while the user types, so this saves the edits
  // to the track that was playing
  useEffect(() => {
    if (!playingPlaylistId || !trackId) return;
    return () => void save(playingPlaylistId);
  }, [playingPlaylistId, save, trackId]);

  if (!playlist || !track) {
    return <p className={styles.message}>Play a track to see its notes.</p>;
  }

  const trackName = removeExtension(track.name);
  const { editorMode, trackMode } = settings;
  const isLyrics = trackMode === "lyrics";

  return (
    <div className={styles.tabContent}>
      <div>
        <h2 className={styles.trackName}>{trackName}</h2>
        <div className={styles.playingFrom}>
          Playing from {playlist.data.title}
        </div>
      </div>
      <SegmentedControl
        ariaLabel="Show for the playing track"
        onChange={(mode) => setSettings({ trackMode: mode })}
        options={TRACK_MODES}
        value={trackMode}
      />
      <SaveStatus playlistId={playingPlaylistId} />
      <NotesStatus state={state}>
        <NoteEditor
          ariaLabel={`${isLyrics ? "Lyrics" : "Note"} for ${trackName}`}
          className={isLyrics ? styles.lyrics : undefined}
          // A new editor for each track and field, so text typed for one
          // never goes to another
          key={`${playingPlaylistId}:${track.id}:${trackMode}`}
          mode={editorMode}
          onBlur={() => save(playingPlaylistId)}
          onChange={(text) =>
            editTrackNotes({
              playlistId: playingPlaylistId,
              trackId: track.id,
              update: { [trackMode]: text },
            })
          }
          placeholder={isLyrics ? "Add lyrics…" : "Add a note…"}
          value={trackNotes.get(track.id)?.[trackMode] ?? ""}
        />
      </NotesStatus>
    </div>
  );
}

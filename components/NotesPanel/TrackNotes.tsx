import { useAudio } from "@/hooks/useAudio";
import { notesSettingsAtom } from "@/state/notes";
import { removeExtension } from "@/utils/file";
import { useAtomValue } from "jotai";
import { TrackNotesEditor } from "./TrackNotesEditor";
import styles from "./notesPanel.module.css";

/**
 * The playing track's name and its note or lyrics, for the side panel. The
 * playing track can come from another playlist than the page.
 */
export function TrackNotes() {
  const { playlist, track } = useAudio();
  const { editorMode } = useAtomValue(notesSettingsAtom);

  if (!playlist || !track) {
    return <p className={styles.message}>Play a track to see its notes.</p>;
  }

  return (
    <div className={styles.trackContent}>
      <div>
        <h3 className={styles.trackName}>{removeExtension(track.name)}</h3>
        <div className={styles.playingFrom}>{playlist.data.title}</div>
      </div>
      <TrackNotesEditor mode={editorMode} playlistId={playlist.meta.id} track={track} />
    </div>
  );
}

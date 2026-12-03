import { useAudio } from "@/hooks/useAudio";
import { notesSettingsAtom } from "@/state/notes";
import { removeExtension } from "@/utils/file";
import { useAtomValue } from "jotai";
import { TrackNotesEditor } from "./TrackNotesEditor";
import styles from "./notesPanel.module.css";

/**
 * The Track tab: the playing track's name and its note or lyrics. The
 * playing track can come from another playlist than the page.
 */
export function TrackNotes() {
  const { playlist, track } = useAudio();
  const { editorMode } = useAtomValue(notesSettingsAtom);

  if (!playlist || !track) {
    return <p className={styles.message}>Play a track to see its notes.</p>;
  }

  return (
    <div className={styles.tabContent}>
      <div>
        <h2 className={styles.trackName}>{removeExtension(track.name)}</h2>
        <div className={styles.playingFrom}>
          Playing from {playlist.data.title}
        </div>
      </div>
      <TrackNotesEditor mode={editorMode} />
    </div>
  );
}

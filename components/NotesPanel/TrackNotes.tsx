import { notesSettingsAtom } from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { shownTrackAtom } from "@/state/selection";
import { removeExtension } from "@/utils/file";
import { useAtomValue } from "jotai";
import { TrackNotesEditor } from "./TrackNotesEditor";
import styles from "./notesPanel.module.css";

/**
 * The name and the note, lyrics, or chords of the track the panel shows,
 * for the side panel: the track the user selected, or else the playing
 * track. The playing track can come from another playlist than the page.
 */
export function TrackNotes() {
  const shown = useAtomValue(shownTrackAtom);
  const playlist = useAtomValue(playlistAtom(shown?.playlistId ?? null));
  const track = playlist?.data.tracks.find((t) => t.id === shown?.trackId);
  const { editorMode } = useAtomValue(notesSettingsAtom);

  if (!playlist || !track) {
    return (
      <p className={styles.message}>Select or play a track to see its notes.</p>
    );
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

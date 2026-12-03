import { NoteEditor } from "@/components/NoteEditor/NoteEditor";
import { useAudio } from "@/hooks/useAudio";
import {
  editNotesTextAtom,
  notesPathAtom,
  notesSettingsAtom,
  notesStateAtom,
  saveNotesAtom,
} from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { NotesStatus } from "./NotesStatus";
import { SaveMessages, SavingSpinner } from "./SaveStatus";
import styles from "./notesPanel.module.css";

type PlaylistNotesProps = {
  playlistId: string;
};

/**
 * The Playlist tab: the playlist's whole notes file. Saves when the editor
 * loses focus, and when the tab closes.
 */
export function PlaylistNotes({ playlistId }: PlaylistNotesProps) {
  const playlist = useAtomValue(playlistAtom(playlistId));
  const state = useAtomValue(notesStateAtom(playlistId));
  const path = useAtomValue(notesPathAtom(playlistId));
  const { editorMode } = useAtomValue(notesSettingsAtom);
  const editText = useSetAtom(editNotesTextAtom);
  const save = useSetAtom(saveNotesAtom);
  const { onPlayFrom } = useAudio();

  // Saves edits that are left when the tab closes without a blur
  useEffect(() => () => void save(playlistId), [playlistId, save]);

  return (
    <div className={styles.tabContent}>
      <div className={styles.controlRow}>
        <div className={styles.path} title={path}>
          {path}
        </div>
        <SavingSpinner playlistId={playlistId} />
      </div>
      <SaveMessages playlistId={playlistId} />
      <NotesStatus state={state}>
        <NoteEditor
          ariaLabel={`Notes for ${playlist?.data.title ?? "the playlist"}`}
          mode={editorMode}
          onBlur={() => save(playlistId)}
          onChange={(text) => editText({ playlistId, text })}
          // Plays the track whose section has the timestamp
          onTimestampClick={(ms, trackId) => {
            if (playlist && trackId) onPlayFrom(playlist.meta.id, trackId, ms);
          }}
          placeholder="Add notes for this playlist…"
          tracks={playlist?.data.tracks}
          value={state.text}
        />
      </NotesStatus>
    </div>
  );
}

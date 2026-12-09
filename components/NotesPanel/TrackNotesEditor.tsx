import { NoteEditor, NoteEditorMode } from "@/components/NoteEditor/NoteEditor";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { useAudio } from "@/hooks/useAudio";
import { playingPlaylistIdAtom } from "@/state/audio";
import { notesSettingsAtom } from "@/state/notes";
import { editTrackNoteAtom, saveTrackNotesAtom, trackTextsAtom } from "@/state/trackNotes";
import { removeExtension } from "@/utils/file";
import { NotesTrackMode } from "@/utils/types";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { NotesStatus } from "./NotesStatus";
import { SaveMessages, SavingSpinner } from "./SaveStatus";
import styles from "./notesPanel.module.css";

const TRACK_MODES: { label: string; value: NotesTrackMode }[] = [
  { label: "Notes", value: "note" },
  { label: "Lyrics", value: "lyrics" },
  { label: "Chords", value: "chords" },
];

// The editor's name before the track name, and its placeholder
const MODE_TEXT: Record<NotesTrackMode, { label: string; placeholder: string }> = {
  chords: { label: "Chords", placeholder: "Add chords…" },
  lyrics: { label: "Lyrics", placeholder: "Add lyrics…" },
  note: { label: "Note", placeholder: "Add a note…" },
};

type TrackNotesEditorProps = {
  mode: NoteEditorMode;
};

/**
 * The playing track's note, lyrics, or chords, with the Notes / Lyrics /
 * Chords control, for the side panel and the full-screen player. Chords are
 * plain text in a monospace font, whatever `mode` is. Saves when the editor loses
 * focus, and when the playing track changes. Shows nothing while nothing
 * plays.
 */
export function TrackNotesEditor({ mode }: TrackNotesEditorProps) {
  const { onPlayFrom, track } = useAudio();
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const trackTexts = useAtomValue(trackTextsAtom(playingPlaylistId));
  const [{ trackMode }, setSettings] = useAtom(notesSettingsAtom);
  const editTrackNote = useSetAtom(editTrackNoteAtom);
  const save = useSetAtom(saveTrackNotesAtom);
  const trackId = track?.id;

  // Saves when the editor closes: when the next track starts while the user
  // types, or when they switch between Notes and Lyrics. A closing editor
  // does not report that it lost focus.
  useEffect(() => {
    if (!playingPlaylistId || !trackId) return;
    return () => void save(playingPlaylistId);
  }, [playingPlaylistId, save, trackId, trackMode]);

  if (!track) return null;

  const trackName = removeExtension(track.name);
  const { label, placeholder } = MODE_TEXT[trackMode];

  return (
    <>
      <div className={styles.controlRow}>
        <SegmentedControl
          ariaLabel="Show for the playing track"
          onChange={(value) => setSettings({ trackMode: value })}
          options={TRACK_MODES}
          value={trackMode}
        />
        <SavingSpinner playlistId={playingPlaylistId} />
      </div>
      <SaveMessages playlistId={playingPlaylistId} />
      <NotesStatus playlistId={playingPlaylistId}>
        <NoteEditor
          ariaLabel={`${label} for ${trackName}`}
          // A new editor for each track and field, so text typed for one
          // never goes to another
          key={`${playingPlaylistId}:${track.id}:${trackMode}`}
          mode={trackMode === "chords" ? "plain" : mode}
          onBlur={() => save(playingPlaylistId)}
          onChange={(text) =>
            editTrackNote({
              field: trackMode,
              playlistId: playingPlaylistId,
              text,
              trackId: track.id,
            })
          }
          onTimestampClick={(ms) => onPlayFrom(playingPlaylistId, track.id, ms)}
          placeholder={placeholder}
          value={trackTexts.get(track.id)?.[trackMode] ?? ""}
        />
      </NotesStatus>
    </>
  );
}

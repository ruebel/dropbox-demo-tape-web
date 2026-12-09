import { NoteEditor, NoteEditorMode } from "@/components/NoteEditor/NoteEditor";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { UnreadDot } from "@/components/UnreadDot/UnreadDot";
import { useAudio } from "@/hooks/useAudio";
import { usePageVisible } from "@/hooks/usePageVisible";
import { usePlaylistPeople } from "@/hooks/usePlaylistPeople";
import { notesSettingsAtom } from "@/state/notes";
import {
  editTrackNoteAtom,
  markSeenAtom,
  saveTrackNotesAtom,
  trackTextsAtom,
  unreadFieldsAtom,
} from "@/state/trackNotes";
import { currentUserAtom } from "@/state/users";
import { removeExtension } from "@/utils/file";
import { NotesTrackMode, PlaylistTrack } from "@/utils/types";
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

// Marks each mode with changes the user has not seen
function getModeOptions(unread: NotesTrackMode[] = []) {
  return TRACK_MODES.map(({ label, value }) => ({
    label: unread.includes(value) ? (
      <>
        {label}
        <UnreadDot />
      </>
    ) : (
      label
    ),
    value,
  }));
}

// The editor's name before the track name, and its placeholder
const MODE_TEXT: Record<NotesTrackMode, { label: string; placeholder: string }> = {
  chords: { label: "Chords", placeholder: "Add chords…" },
  lyrics: { label: "Lyrics", placeholder: "Add lyrics…" },
  note: { label: "Note", placeholder: "Add a note…" },
};

type TrackNotesEditorProps = {
  // Stretches the Notes / Lyrics / Chords control across the row, with
  // buttons tall enough to tap, for the full-screen view on phones
  isFullWidth?: boolean;
  mode: NoteEditorMode;
  // The playlist the track is in
  playlistId: string;
  track: PlaylistTrack;
};

/**
 * A track's note, lyrics, or chords, with the Notes / Lyrics / Chords
 * control, for the side panel and the full-screen player. A click on a
 * timestamp plays the track from that time. Chords are plain text in a
 * monospace font, whatever `mode` is. A dot marks a text with changes the
 * user has not seen, and the shown text counts as seen while the page is on
 * screen. Saves when the editor loses focus, and when the track changes.
 */
export function TrackNotesEditor({
  isFullWidth = false,
  mode,
  playlistId,
  track,
}: TrackNotesEditorProps) {
  const { onPlayFrom } = useAudio();
  const trackTexts = useAtomValue(trackTextsAtom(playlistId));
  const [{ trackMode }, setSettings] = useAtom(notesSettingsAtom);
  const editTrackNote = useSetAtom(editTrackNoteAtom);
  const save = useSetAtom(saveTrackNotesAtom);
  const markSeen = useSetAtom(markSeenAtom);
  const unread = useAtomValue(unreadFieldsAtom(playlistId));
  const isPageVisible = usePageVisible();
  const people = usePlaylistPeople(playlistId);
  const currentUser = useAtomValue(currentUserAtom);
  const trackId = track.id;
  const unreadFields = unread.get(trackId);
  const isShownUnread = !!unreadFields?.includes(trackMode);

  // A text counts as seen once it shows. A change that arrives while it
  // shows counts as seen too.
  useEffect(() => {
    if (!isPageVisible || !isShownUnread) return;
    markSeen({ field: trackMode, playlistId, trackId });
  }, [isPageVisible, isShownUnread, markSeen, playlistId, trackId, trackMode]);

  // Saves when the editor closes: when the panel moves to another track while
  // the user types, or when they switch between Notes and Lyrics. A closing editor
  // does not report that it lost focus.
  useEffect(() => {
    return () => void save(playlistId);
  }, [playlistId, save, trackId, trackMode]);

  const trackName = removeExtension(track.name);
  const { label, placeholder } = MODE_TEXT[trackMode];

  return (
    <>
      <div className={styles.controlRow}>
        <SegmentedControl
          ariaLabel={`Show for ${trackName}`}
          isFullWidth={isFullWidth}
          onChange={(value) => setSettings({ trackMode: value })}
          options={getModeOptions(unreadFields)}
          value={trackMode}
        />
        <SavingSpinner playlistId={playlistId} />
      </div>
      <SaveMessages playlistId={playlistId} />
      <NotesStatus playlistId={playlistId}>
        <NoteEditor
          ariaLabel={`${label} for ${trackName}`}
          currentAccountId={currentUser?.account_id}
          // A new editor for each track and field, so text typed for one
          // never goes to another
          key={`${playlistId}:${track.id}:${trackMode}`}
          mode={trackMode === "chords" ? "plain" : mode}
          onBlur={() => save(playlistId)}
          onChange={(text) =>
            editTrackNote({
              field: trackMode,
              playlistId,
              text,
              trackId: track.id,
            })
          }
          onTimestampClick={(ms) => onPlayFrom(playlistId, track.id, ms)}
          people={people}
          placeholder={placeholder}
          value={trackTexts.get(track.id)?.[trackMode] ?? ""}
        />
      </NotesStatus>
    </>
  );
}

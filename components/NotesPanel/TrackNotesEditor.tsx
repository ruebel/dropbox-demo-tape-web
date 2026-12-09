import { NoteEditor, NoteEditorMode } from "@/components/NoteEditor/NoteEditor";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { UnreadDot } from "@/components/UnreadDot/UnreadDot";
import { useAudio } from "@/hooks/useAudio";
import { usePageVisible } from "@/hooks/usePageVisible";
import { usePlaylistPeople } from "@/hooks/usePlaylistPeople";
import { playingPlaylistIdAtom } from "@/state/audio";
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
  mode: NoteEditorMode;
};

/**
 * The playing track's note, lyrics, or chords, with the Notes / Lyrics /
 * Chords control, for the side panel and the full-screen player. Chords are
 * plain text in a monospace font, whatever `mode` is. A dot marks a text
 * with changes the user has not seen, and the shown text counts as seen
 * while the page is on screen. Saves when the editor loses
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
  const markSeen = useSetAtom(markSeenAtom);
  const unread = useAtomValue(unreadFieldsAtom(playingPlaylistId));
  const isPageVisible = usePageVisible();
  const people = usePlaylistPeople(playingPlaylistId);
  const currentUser = useAtomValue(currentUserAtom);
  const trackId = track?.id;
  const unreadFields = trackId ? unread.get(trackId) : undefined;
  const isShownUnread = !!unreadFields?.includes(trackMode);

  // A text counts as seen once it shows. A change that arrives while it
  // shows counts as seen too.
  useEffect(() => {
    if (!playingPlaylistId || !trackId || !isPageVisible || !isShownUnread) return;
    markSeen({ field: trackMode, playlistId: playingPlaylistId, trackId });
  }, [isPageVisible, isShownUnread, markSeen, playingPlaylistId, trackId, trackMode]);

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
          options={getModeOptions(unreadFields)}
          value={trackMode}
        />
        <SavingSpinner playlistId={playingPlaylistId} />
      </div>
      <SaveMessages playlistId={playingPlaylistId} />
      <NotesStatus playlistId={playingPlaylistId}>
        <NoteEditor
          ariaLabel={`${label} for ${trackName}`}
          currentAccountId={currentUser?.account_id}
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
          people={people}
          placeholder={placeholder}
          value={trackTexts.get(track.id)?.[trackMode] ?? ""}
        />
      </NotesStatus>
    </>
  );
}

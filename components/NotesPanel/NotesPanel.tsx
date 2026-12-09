"use client";

import { IconButton } from "@/components/IconButton/IconButton";
import { CloseIcon } from "@/components/icons/CloseIcon";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { useRefreshTrackNotes } from "@/hooks/useRefreshTrackNotes";
import { useWarnUnsavedNotes } from "@/hooks/useWarnUnsavedNotes";
import { playingPlaylistIdAtom } from "@/state/audio";
import { DEFAULT_PANEL_WIDTH, notesSettingsAtom } from "@/state/notes";
import { NotesEditorMode } from "@/utils/types";
import { useAtom, useAtomValue } from "jotai";
import { useId, useState, useSyncExternalStore } from "react";
import { ResizeHandle } from "./ResizeHandle";
import { TrackNotes } from "./TrackNotes";
import styles from "./notesPanel.module.css";

// The title, the Preview / Source control and the close button fit in one
// row, and so do the Notes / Lyrics / Chords control and the spinner
const MIN_WIDTH = 360;

const EDITOR_MODES: { label: string; value: NotesEditorMode }[] = [
  { label: "Preview", value: "preview" },
  { label: "Source", value: "source" },
];

// The screens where the panel is hidden (see .panel in the CSS)
const PHONE_QUERY = "(max-width: 768px)";

function subscribeToPhone(onChange: () => void) {
  const query = window.matchMedia?.(PHONE_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

/**
 * Whether the screen is a phone's, where the CSS hides the panel
 */
function useIsPhone() {
  return useSyncExternalStore(
    subscribeToPhone,
    () => window.matchMedia?.(PHONE_QUERY).matches ?? false,
    () => false
  );
}

function subscribeToResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The widest the panel can be: half the window, so the track list keeps
 * room. Follows the window as it resizes.
 */
function useMaxWidth() {
  const windowWidth = useSyncExternalStore(
    subscribeToResize,
    () => window.innerWidth,
    () => 0
  );
  return Math.max(MIN_WIDTH, Math.floor(windowWidth / 2));
}

type NotesPanelProps = {
  // The playlist the page shows
  playlistId: string;
};

/**
 * The side panel on the playlist page, with the playing track's notes.
 * Downloads the page's playlist again when it mounts, for the track list's
 * notes icons, and the playing track's playlist when that is another
 * playlist. Shows nothing on phones, so a text no one can see does not
 * count as seen.
 */
export function NotesPanel({ playlistId }: NotesPanelProps) {
  const [settings, setSettings] = useAtom(notesSettingsAtom);
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const titleId = useId();
  // The width during a drag. The saved width changes when the drag ends, so
  // the local cache is not written on every pointer move.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const maxWidth = useMaxWidth();
  const isPhone = useIsPhone();
  useRefreshTrackNotes(playlistId);
  useRefreshTrackNotes(
    playingPlaylistId && playingPlaylistId !== playlistId ? playingPlaylistId : null
  );
  useAutoSaveNotes([playlistId, playingPlaylistId]);
  useWarnUnsavedNotes([playlistId, playingPlaylistId]);

  if (!settings.isPanelOpen || isPhone) return null;

  // A smaller window makes the panel narrower without changing the saved width
  const width = Math.min(Math.max(dragWidth ?? settings.panelWidth, MIN_WIDTH), maxWidth);

  function saveWidth(panelWidth: number) {
    setDragWidth(null);
    setSettings({ panelWidth });
  }

  return (
    <aside aria-labelledby={titleId} className={styles.panel} style={{ width }}>
      <ResizeHandle
        ariaLabel="Resize notes"
        max={maxWidth}
        min={MIN_WIDTH}
        onChange={setDragWidth}
        onCommit={saveWidth}
        onReset={() => saveWidth(DEFAULT_PANEL_WIDTH)}
        width={width}
      />
      <div className={styles.header}>
        <h2 className={styles.title} id={titleId}>
          Notes
        </h2>
        <div className={styles.headerActions}>
          <SegmentedControl
            ariaLabel="Editor mode"
            onChange={(editorMode) => setSettings({ editorMode })}
            options={EDITOR_MODES}
            value={settings.editorMode}
          />
          <IconButton
            ariaLabel="Hide notes"
            isSimple={true}
            onClick={() => setSettings({ isPanelOpen: false })}
          >
            <CloseIcon size={20} />
          </IconButton>
        </div>
      </div>
      <div className={styles.body}>
        <TrackNotes />
      </div>
    </aside>
  );
}

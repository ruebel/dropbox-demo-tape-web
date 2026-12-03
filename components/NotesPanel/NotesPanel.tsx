"use client";

import { IconButton } from "@/components/IconButton/IconButton";
import { CloseIcon } from "@/components/icons/CloseIcon";
import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";
import { useLoadNotes } from "@/hooks/useLoadNotes";
import { useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { useWarnUnsavedNotes } from "@/hooks/useWarnUnsavedNotes";
import { playingPlaylistIdAtom } from "@/state/audio";
import { DEFAULT_PANEL_WIDTH, notesSettingsAtom } from "@/state/notes";
import { NotesEditorMode, NotesPanelTab } from "@/utils/types";
import { useAtom, useAtomValue } from "jotai";
import { useId, useState, useSyncExternalStore } from "react";
import { PlaylistNotes } from "./PlaylistNotes";
import { ResizeHandle } from "./ResizeHandle";
import { TrackNotes } from "./TrackNotes";
import styles from "./notesPanel.module.css";

// The tabs, the Preview / Source control and the close button fit in one row
const MIN_WIDTH = 360;

const EDITOR_MODES: { label: string; value: NotesEditorMode }[] = [
  { label: "Preview", value: "preview" },
  { label: "Source", value: "source" },
];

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

const TABS: { label: string; value: NotesPanelTab }[] = [
  { label: "Playlist", value: "playlist" },
  { label: "Track", value: "track" },
];

type NotesPanelProps = {
  // The playlist the page shows
  playlistId: string;
};

/**
 * The side panel on the playlist page: the page's notes file in the Playlist
 * tab, and the playing track's notes in the Track tab. Loads the page's notes
 * when it mounts, and the playing track's playlist notes when that is another
 * playlist. Hidden on phones.
 */
export function NotesPanel({ playlistId }: NotesPanelProps) {
  const [settings, setSettings] = useAtom(notesSettingsAtom);
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const tabsId = useId();
  // The width during a drag. The saved width changes when the drag ends, so
  // the local cache is not written on every pointer move.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const maxWidth = useMaxWidth();
  useLoadNotes(playlistId);
  useLoadNotes(playingPlaylistId && playingPlaylistId !== playlistId ? playingPlaylistId : null);
  useAutoSaveNotes([playlistId, playingPlaylistId]);
  useWarnUnsavedNotes([playlistId, playingPlaylistId]);

  if (!settings.isPanelOpen) return null;

  const tabId = (tab: NotesPanelTab) => `${tabsId}-${tab}`;
  const panelId = `${tabsId}-panel`;
  // A smaller window makes the panel narrower without changing the saved width
  const width = Math.min(Math.max(dragWidth ?? settings.panelWidth, MIN_WIDTH), maxWidth);

  function saveWidth(panelWidth: number) {
    setDragWidth(null);
    setSettings({ panelWidth });
  }

  return (
    <aside aria-label="Notes" className={styles.panel} style={{ width }}>
      <ResizeHandle
        ariaLabel="Resize notes"
        max={maxWidth}
        min={MIN_WIDTH}
        onChange={setDragWidth}
        onCommit={saveWidth}
        onReset={() => saveWidth(DEFAULT_PANEL_WIDTH)}
        width={width}
      />
      <div className={styles.tabs}>
        <div className={styles.tabList} role="tablist">
          {TABS.map((tab) => (
            <button
              aria-controls={panelId}
              aria-selected={settings.panelTab === tab.value}
              className={styles.tab}
              id={tabId(tab.value)}
              key={tab.value}
              onClick={() => setSettings({ panelTab: tab.value })}
              role="tab"
              type="button"
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className={styles.tabActions}>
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
      <div
        aria-labelledby={tabId(settings.panelTab)}
        className={styles.tabPanel}
        id={panelId}
        role="tabpanel"
      >
        {settings.panelTab === "playlist" ? (
          <PlaylistNotes playlistId={playlistId} />
        ) : (
          <TrackNotes />
        )}
      </div>
    </aside>
  );
}

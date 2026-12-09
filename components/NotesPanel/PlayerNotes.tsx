"use client";

import { ButtonLink } from "@/components/ButtonLink/ButtonLink";
import { UnreadDot } from "@/components/UnreadDot/UnreadDot";
import { useAudio } from "@/hooks/useAudio";
import { useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { useRefreshTrackNotes } from "@/hooks/useRefreshTrackNotes";
import { useWarnUnsavedNotes } from "@/hooks/useWarnUnsavedNotes";
import { playingPlaylistIdAtom } from "@/state/audio";
import { notesSettingsAtom } from "@/state/notes";
import { unreadFieldsAtom } from "@/state/trackNotes";
import { NotesTrackMode } from "@/utils/types";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { PlayerNotesView } from "./PlayerNotesView";
import styles from "./notesPanel.module.css";

/**
 * Notes, Lyrics, and Chords buttons in the full-screen player on phones,
 * where there is no side panel. Each opens the playing track's text in a view
 * that covers the screen. A dot marks a text with changes the user has not
 * seen. Downloads the playlist again when it mounts, to show notes someone
 * else saved since the last sync.
 */

const BUTTONS: { label: string; mode: NotesTrackMode }[] = [
  { label: "Notes", mode: "note" },
  { label: "Lyrics", mode: "lyrics" },
  { label: "Chords", mode: "chords" },
];
export function PlayerNotes() {
  const { track } = useAudio();
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const setSettings = useSetAtom(notesSettingsAtom);
  const [isOpen, setIsOpen] = useState(false);
  const unread = useAtomValue(unreadFieldsAtom(playingPlaylistId));
  useRefreshTrackNotes(playingPlaylistId || null);
  useAutoSaveNotes([playingPlaylistId]);
  useWarnUnsavedNotes([playingPlaylistId]);

  if (!track) return null;

  function open(trackMode: NotesTrackMode) {
    setSettings({ trackMode });
    setIsOpen(true);
  }

  return (
    <>
      <div className={styles.playerNotesButtons}>
        {BUTTONS.map(({ label, mode }) => (
          <ButtonLink key={mode} onClick={() => open(mode)} size="small">
            {label}
            {unread.get(track.id)?.includes(mode) && <UnreadDot />}
          </ButtonLink>
        ))}
      </div>
      {isOpen && <PlayerNotesView onClose={() => setIsOpen(false)} />}
    </>
  );
}

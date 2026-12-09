"use client";

import { ButtonLink } from "@/components/ButtonLink/ButtonLink";
import { useAudio } from "@/hooks/useAudio";
import { useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { useRefreshTrackNotes } from "@/hooks/useRefreshTrackNotes";
import { useWarnUnsavedNotes } from "@/hooks/useWarnUnsavedNotes";
import { playingPlaylistIdAtom } from "@/state/audio";
import { notesSettingsAtom } from "@/state/notes";
import { NotesTrackMode } from "@/utils/types";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { PlayerNotesView } from "./PlayerNotesView";
import styles from "./notesPanel.module.css";

/**
 * Notes, Lyrics, and Chords buttons in the full-screen player on phones,
 * where there is no side panel. Each opens the playing track's text in a view
 * that covers the screen. Downloads the playlist again when it mounts, to
 * show notes someone else saved since the last sync.
 */
export function PlayerNotes() {
  const { track } = useAudio();
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const setSettings = useSetAtom(notesSettingsAtom);
  const [isOpen, setIsOpen] = useState(false);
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
        <ButtonLink onClick={() => open("note")} size="small">
          Notes
        </ButtonLink>
        <ButtonLink onClick={() => open("lyrics")} size="small">
          Lyrics
        </ButtonLink>
        <ButtonLink onClick={() => open("chords")} size="small">
          Chords
        </ButtonLink>
      </div>
      {isOpen && <PlayerNotesView onClose={() => setIsOpen(false)} />}
    </>
  );
}

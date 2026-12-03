"use client";

import { ButtonLink } from "@/components/ButtonLink/ButtonLink";
import { useAudio } from "@/hooks/useAudio";
import { useLoadNotes } from "@/hooks/useLoadNotes";
import { useAutoSaveNotes } from "@/hooks/useAutoSaveNotes";
import { useWarnUnsavedNotes } from "@/hooks/useWarnUnsavedNotes";
import { playingPlaylistIdAtom } from "@/state/audio";
import { notesSettingsAtom } from "@/state/notes";
import { NotesTrackMode } from "@/utils/types";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { PlayerNotesView } from "./PlayerNotesView";
import styles from "./notesPanel.module.css";

/**
 * Notes and Lyrics buttons in the full-screen player on phones, where there
 * is no side panel. Each opens the playing track's note or lyrics in a view
 * that covers the screen. Downloads the notes when they are not loaded yet.
 */
export function PlayerNotes() {
  const { track } = useAudio();
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const setSettings = useSetAtom(notesSettingsAtom);
  const [isOpen, setIsOpen] = useState(false);
  useLoadNotes(playingPlaylistId || null, { onlyIfNotLoaded: true });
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
      </div>
      {isOpen && <PlayerNotesView onClose={() => setIsOpen(false)} />}
    </>
  );
}

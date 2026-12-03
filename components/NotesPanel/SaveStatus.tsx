import { dismissNotesConflictAtom, notesStateAtom, saveNotesAtom } from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { removeExtension } from "@/utils/file";
import { NotesConflict } from "@/utils/notesMerge";
import { PlaylistTrack } from "@/utils/types";
import { useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import styles from "./notesPanel.module.css";

type SaveStatusProps = {
  playlistId: string;
};

/**
 * A small grey spinner while a save runs, read as "Saving…" by screen
 * readers. Meant for the end of a row that is there anyway, so it takes no
 * room of its own.
 */
export function SavingSpinner({ playlistId }: SaveStatusProps) {
  const { isSaving } = useAtomValue(notesStateAtom(playlistId));

  // The live region stays in the page, so screen readers hear each change
  return (
    <span aria-live="polite" className={styles.savingStatus} role="status">
      {isSaving && (
        <>
          <span aria-hidden="true" className={styles.spinner} />
          <span className={styles.visuallyHidden}>Saving…</span>
        </>
      )}
    </span>
  );
}

/**
 * A message with "Try again" when a save failed, and the user's text when it
 * could not be merged with someone else's changes. Nothing otherwise.
 */
export function SaveMessages({ playlistId }: SaveStatusProps) {
  const state = useAtomValue(notesStateAtom(playlistId));
  const tracks = useAtomValue(playlistAtom(playlistId))?.data.tracks ?? [];
  const save = useSetAtom(saveNotesAtom);
  const dismiss = useSetAtom(dismissNotesConflictAtom);

  return (
    <>
      {state.conflict && (
        <ConflictMessage
          conflict={state.conflict}
          onDismiss={() => dismiss(playlistId)}
          tracks={tracks}
        />
      )}
      {state.status === "ready" && !!state.error && !state.isSaving && (
        <div className={styles.saveError} role="alert">
          <span>Couldn&apos;t save the notes. Your changes are kept.</span>
          <button className={styles.textButton} onClick={() => save(playlistId)} type="button">
            Try again
          </button>
        </div>
      )}
    </>
  );
}

type ConflictMessageProps = {
  conflict: NotesConflict;
  onDismiss: () => void;
  tracks: PlaylistTrack[];
};

function ConflictMessage({ conflict, onDismiss, tracks }: ConflictMessageProps) {
  const [isCopied, setIsCopied] = useState(false);
  const trackName = (id: string) =>
    removeExtension(tracks.find((track) => track.id === id)?.name ?? "") || "A track";

  const parts =
    conflict.kind === "file"
      ? [{ label: "Your notes file", text: conflict.text }]
      : conflict.items.map((item) => ({
          label: `${trackName(item.trackId)}: ${item.field === "lyrics" ? "lyrics" : "note"}`,
          text: item.text,
        }));

  async function copy() {
    await navigator.clipboard.writeText(parts.map((part) => part.text).join("\n\n"));
    setIsCopied(true);
  }

  return (
    <div className={styles.conflict} role="alert">
      <p>
        Someone else changed these notes in Dropbox at the same time, so their
        version is kept. Your text is below, so you can add it again.
      </p>
      {parts.map((part) => (
        <div key={part.label}>
          <div className={styles.conflictLabel}>{part.label}</div>
          <pre className={styles.conflictText}>{part.text}</pre>
        </div>
      ))}
      <div className={styles.conflictActions}>
        <button className={styles.textButton} onClick={copy} type="button">
          {isCopied ? "Copied" : "Copy"}
        </button>
        <button className={styles.textButton} onClick={onDismiss} type="button">
          Dismiss
        </button>
      </div>
    </div>
  );
}

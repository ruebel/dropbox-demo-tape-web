import { Progress } from "@/components/Progress/Progress";
import { playlistAtom } from "@/state/playlists";
import { trackNotesStateAtom } from "@/state/trackNotes";
import { useAtomValue } from "jotai";
import { ReactNode } from "react";
import styles from "./notesPanel.module.css";

type NotesStatusProps = {
  // Shown once the notes are in the playlist
  children: ReactNode;
  playlistId: string;
};

/**
 * Shows the children, except for a playlist whose notes are still in an
 * old notes file: a progress bar while the refresh moves them into the
 * playlist, and a message when it could not
 */
export function NotesStatus({ children, playlistId }: NotesStatusProps) {
  const hasNotesFile = !!useAtomValue(playlistAtom(playlistId))?.data.notes;
  const { isRefreshing } = useAtomValue(trackNotesStateAtom(playlistId));

  if (!hasNotesFile) return children;
  if (isRefreshing) return <Progress />;

  return (
    <p className={styles.message} role="alert">
      Couldn&apos;t load the notes. Check your connection.
    </p>
  );
}

import { Progress } from "@/components/Progress/Progress";
import { NotesState } from "@/state/notes";
import { ReactNode } from "react";
import styles from "./notesPanel.module.css";

type NotesStatusProps = {
  // Shown once the notes are loaded
  children: ReactNode;
  state: NotesState;
};

/**
 * Shows a progress bar while the notes load, a message when they could not
 * load, and the children once they are loaded
 */
export function NotesStatus({ children, state }: NotesStatusProps) {
  if (state.status === "error") {
    return (
      <p className={styles.message} role="alert">
        Couldn&apos;t load the notes. Check your connection.
      </p>
    );
  }

  if (state.status !== "ready") return <Progress />;

  return children;
}

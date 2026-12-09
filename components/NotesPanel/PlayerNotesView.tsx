import { IconButton } from "@/components/IconButton/IconButton";
import { CloseIcon } from "@/components/icons/CloseIcon";
import { useAudio } from "@/hooks/useAudio";
import { removeExtension } from "@/utils/file";
import { KeyboardEvent, useEffect, useId, useRef } from "react";
import { TrackNotesEditor } from "./TrackNotesEditor";
import styles from "./notesPanel.module.css";

type PlayerNotesViewProps = {
  onClose: () => void;
};

/**
 * The playing track's note or lyrics on a full screen, on top of the
 * full-screen player, so there is room to type on a phone. The X (or
 * Escape) closes it, and the editor saves as it closes. Follows the playing
 * track.
 */
export function PlayerNotesView({ onClose }: PlayerNotesViewProps) {
  const { playlist, track } = useAudio();
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // Moves focus into the view, so the keyboard and screen readers start here.
  // The view itself, not the X, so the X does not show a focus ring.
  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  if (!playlist || !track) return null;

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") onClose();
  }

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className={styles.notesView}
      onKeyDown={handleKeyDown}
      ref={rootRef}
      role="dialog"
      tabIndex={-1}
    >
      <div className={styles.notesViewBar}>
        <span className={styles.notesViewClose}>
          <IconButton ariaLabel="Close notes" isSimple={true} onClick={onClose}>
            <CloseIcon size={24} />
          </IconButton>
        </span>
        <div className={styles.notesViewTitle}>
          <h2 className={styles.notesViewTrack} id={titleId}>
            {removeExtension(track.name)}
          </h2>
          <div className={styles.notesViewPlaylist}>{playlist.data.title}</div>
        </div>
        {/* Keeps the title centered across from the X */}
        <span aria-hidden="true" />
      </div>
      <div className={styles.notesViewBody}>
        <TrackNotesEditor
          isFullWidth={true}
          mode="preview"
          playlistId={playlist.meta.id}
          track={track}
        />
      </div>
    </div>
  );
}

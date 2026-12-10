import { PlaylistTrack } from "@/utils/types";

import { ErrorIcon } from "@/components/icons/ErrorIcon";
import { HeadsetIcon } from "@/components/icons/HeadsetIcon";
import { NotesIcon } from "@/components/icons/NotesIcon";
import { PauseIcon } from "@/components/icons/PauseIcon";
import { PlayIcon } from "@/components/icons/PlayIcon";
import { Tooltip } from "@/components/Tooltip/Tooltip";
import {
  audioStateAtom,
  playingPlaylistIdAtom,
  playingTrackIdAtom,
  sessionTrackErrorsAtom,
} from "@/state/audio";
import { userByIdAtom } from "@/state/users";
import { getModifiedBy, removeExtension } from "@/utils/file";
import { styleArray } from "@/utils/style";
import { describeUnheard, UnheardKind } from "@/utils/trackVersions";
import { getMMSSFromMs } from "@/utils/time";
import { formatRelative } from "date-fns/formatRelative";
import { useAtomValue } from "jotai";
import { MouseEvent, useId } from "react";
import styles from "./track.module.css";

/**
 * What a track has, for its notes icon, such as "notes", "lyrics and
 * chords", or "notes, lyrics, and chords". Null for none.
 */
function getNotesKind(hasNote: boolean, hasLyrics: boolean, hasChords: boolean) {
  const kinds = [hasNote && "notes", hasLyrics && "lyrics", hasChords && "chords"].filter(
    (kind): kind is string => !!kind
  );
  if (kinds.length < 3) return kinds.join(" and ") || null;
  return `${kinds[0]}, ${kinds[1]}, and ${kinds[2]}`;
}

type TrackProps = {
  // The folder the track's file is in, shown under the title
  folder?: string;
  // Show a notes icon after the name when the track has a note, lyrics, or
  // chords
  hasChords?: boolean;
  hasLyrics?: boolean;
  hasNote?: boolean;
  // Lines that say who changed which texts since the user saw them, such as
  // "Notes updated by Sam Lee on Dec 9". The notes icon gets the accent
  // color, and its hover text shows them.
  unreadChanges?: string[];
  index: number;
  // Shows the row as the selected track
  isSelected?: boolean;
  // Plays or pauses the track: for a key press (Enter or Space), a click on
  // the play icon, and, without onSelect, any click
  onClick: (id: string) => void;
  // Called for a double click on the row, with onSelect
  onDoubleClick?: (id: string) => void;
  // Called instead of onClick for a click on the notes icon
  onNotesClick?: (id: string) => void;
  // With it, one click on the row selects the track and a double click calls
  // onDoubleClick, as on a desktop. Without it, a click plays or pauses, as
  // on a phone.
  onSelect?: (id: string) => void;
  // The playlist the row is in. The row shows as playing only when this
  // playlist is the one playing, because a file can be in more than one.
  playlistId: string;
  // False when the error message is already shown next to the track
  showErrorTooltip?: boolean;
  track: PlaylistTrack;
  // Shows a dot before the name when someone else added the track, or
  // uploaded a new version, since the user last played it
  unheard?: UnheardKind | null;
};

export function Track({
  folder,
  hasChords = false,
  hasLyrics = false,
  hasNote = false,
  index,
  isSelected = false,
  onClick,
  onDoubleClick,
  onNotesClick,
  onSelect,
  playlistId,
  showErrorTooltip = true,
  track,
  unheard = null,
  unreadChanges = [],
}: TrackProps) {
  const user = useAtomValue(userByIdAtom(getModifiedBy(track)));
  const playingPlaylistId = useAtomValue(playingPlaylistIdAtom);
  const playingTrackId = useAtomValue(playingTrackIdAtom);
  const isPlaying = playingPlaylistId === playlistId && playingTrackId === track.id;
  const audioState = useAtomValue(audioStateAtom);
  // The current track is playing or about to
  const isSounding =
    isPlaying && (audioState === "playing" || audioState === "loading");
  const errorId = useId();
  // A saved error, or one from this session (such as a dropped connection)
  const sessionError = useAtomValue(sessionTrackErrorsAtom)[track.id];
  const error = track.error || sessionError;
  const hasErrorTooltip = !!error && showErrorTooltip;
  const notesTooltipId = useId();
  const unheardTooltipId = useId();
  // Who uploaded the file and when, for the hover text of the dot
  const unheardLabel =
    unheard && describeUnheard(unheard, user?.name.display_name, track.server_modified);
  const notesKind = getNotesKind(hasNote, hasLyrics, hasChords);
  const hasUnread = unreadChanges.length > 0;

  function handleClick(event: MouseEvent) {
    // A key press has no click count, and plays or pauses
    if (!onSelect || event.detail === 0) {
      onClick(track.id);
    } else if (event.detail === 1) {
      onSelect(track.id);
    } else if (event.detail === 2) {
      onDoubleClick?.(track.id);
    }
  }

  return (
    <button
      aria-describedby={hasErrorTooltip ? errorId : undefined}
      className={styleArray([
        styles.track,
        isPlaying && styles.trackPlaying,
        isSelected && styles.trackSelected,
        !!error && styles.trackError,
      ])}
      onClick={handleClick}
    >
      <span className={styles.number}>
        {error ? (
          <span className={styles.errorIcon}>
            <ErrorIcon size={20} />
            {hasErrorTooltip && <Tooltip id={errorId}>{error}</Tooltip>}
          </span>
        ) : (
          <>
            <span className={styles.numberResting}>
              {isSounding ? <HeadsetIcon size={20} /> : index}
            </span>
            {/* Shown instead on hover and focus: what a click on it does */}
            <span
              className={styles.numberHover}
              onClick={
                onSelect &&
                ((event) => {
                  // Plays or pauses in one click, without selecting the row
                  event.stopPropagation();
                  // The second click of a double click would undo the first
                  if (event.detail > 1) return;
                  onClick(track.id);
                })
              }
            >
              {isPlaying && audioState === "playing" ? (
                <PauseIcon size={20} />
              ) : (
                <PlayIcon size={20} />
              )}
            </span>
          </>
        )}
      </span>
      <span className={styles.title}>
        <span className={styles.nameRow}>
          {unheardLabel && (
            // Screen readers get the text after the name
            <span aria-hidden="true" className={styles.unheardDot}>
              <Tooltip id={unheardTooltipId}>{unheardLabel}</Tooltip>
            </span>
          )}
          <span className={styles.trackName}>{removeExtension(track.name)}</span>
          {unheardLabel && (
            <span className={styles.visuallyHidden}>
              , {unheardLabel[0].toLowerCase() + unheardLabel.slice(1)}
            </span>
          )}
          {notesKind && (
            <span
              className={styleArray([styles.notesIcon, hasUnread && styles.notesIconUnread])}
              onClick={
                onNotesClick &&
                ((event) => {
                  // The row's own click would run too
                  event.stopPropagation();
                  onNotesClick(track.id);
                })
              }
            >
              <NotesIcon size={16} />
              <span className={styles.visuallyHidden}>
                {hasUnread ? `, ${unreadChanges.join("; ")}` : `, has ${notesKind}`}
              </span>
              {/* Shown on hover. Screen readers get the text above. */}
              <span aria-hidden="true">
                <Tooltip id={notesTooltipId}>
                  {hasUnread
                    ? unreadChanges.map((line) => (
                        <span className={styles.tooltipLine} key={line}>
                          {line}
                        </span>
                      ))
                    : `Track has ${notesKind}`}
                </Tooltip>
              </span>
            </span>
          )}
        </span>
        {folder && (
          <span className={styles.folder}>
            {/* Keeps the path left to right inside the right-to-left box */}
            <span dir="ltr">{folder}</span>
          </span>
        )}
      </span>
      <span className={styles.duration}>
        {track.duration ? getMMSSFromMs(track.duration * 1000) : "--:--"}
      </span>
      <span className={styles.updated}>
        <span>
          Updated {formatRelative(new Date(track.server_modified), new Date())}
        </span>
        {user && (
          <span className={styles.updatedBy}>by {user.name.display_name}</span>
        )}
      </span>
    </button>
  );
}

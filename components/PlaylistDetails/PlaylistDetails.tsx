import { ButtonLink } from "@/components/ButtonLink/ButtonLink";
import { ConfirmationButton } from "@/components/ConfirmationButton/ConfirmationButton";
import { IconButton } from "@/components/IconButton/IconButton";
import { NotesIcon } from "@/components/icons/NotesIcon";
import { List } from "@/components/List/List";
import { PlaylistHeader } from "@/components/PlaylistHeader/PlaylistHeader";
import { Progress } from "@/components/Progress/Progress";
import { ReplaceTrack } from "@/components/ReplaceTrack/ReplaceTrack";
import { Track } from "@/components/Track/Track";
import { useAudio } from "@/hooks/useAudio";
import { useDeletePlaylist } from "@/hooks/useDeletePlaylist";
import { logError } from "@/hooks/useErrorTracking";
import { useFolderSync } from "@/hooks/useFolderSync";
import { useIsPhone } from "@/hooks/useIsPhone";
import { useRefreshTrackVersions } from "@/hooks/useRefreshTrackVersions";
import { notesSettingsAtom } from "@/state/notes";
import { playlistAtom } from "@/state/playlists";
import { selectedTrackAtom } from "@/state/selection";
import { trackTextsAtom, unreadChangesAtom } from "@/state/trackNotes";
import { unheardTracksAtom } from "@/state/trackVersions";
import { getUnknownUsersAtom, usersAtom } from "@/state/users";
import { HOME } from "@/utils/constants";
import { getModifiedBy, getPathWithoutFileName } from "@/utils/file";
import { describeNoteChanges } from "@/utils/noteChanges";
import { Playlist } from "@/utils/types";
import { editPlaylistUrl } from "@/utils/url";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import styles from "./playlistDetails.module.css";

// Loaded only on this page, because the editor in it is large
const NotesPanel = dynamic(
  () => import("@/components/NotesPanel/NotesPanel").then((m) => m.NotesPanel),
  { ssr: false }
);

type PlaylistDetailsProps = {
  id: string;
};

export function PlaylistDetails({ id }: PlaylistDetailsProps) {
  const playlist = useAtomValue(playlistAtom(id));
  const {
    audioState,
    onPause,
    onPlay,
    onResume,
    playlist: playingPlaylist,
    track,
  } = useAudio();
  const isPhone = useIsPhone();
  const [selectedTrack, setSelectedTrack] = useAtom(selectedTrackAtom);
  const {
    errorMessage: deleteErrorMessage,
    isLoading,
    onDeletePlaylist,
  } = useDeletePlaylist();
  const { errorMessage, isSyncing } = useFolderSync(id);
  useRefreshTrackVersions(id);
  const [{ isPanelOpen: isNotesOpen }, setNotesSettings] =
    useAtom(notesSettingsAtom);
  // The notes panel loads the notes, even while it is closed
  const trackTexts = useAtomValue(trackTextsAtom(id));
  const unreadChanges = useAtomValue(unreadChangesAtom(id));
  const unheardTracks = useAtomValue(unheardTracksAtom(id));
  const users = useAtomValue(usersAtom);
  const fetchUsers = useSetAtom(getUnknownUsersAtom);
  // The people who changed unread texts or uploaded unheard tracks, for
  // their names
  const authorIds = [
    ...new Set([
      ...[...unreadChanges.values()].flat().map((c) => c.updatedBy),
      ...(playlist?.data.tracks ?? [])
        .filter((t) => unheardTracks.has(t.id))
        .map(getModifiedBy),
    ]),
  ]
    .filter(Boolean)
    .sort()
    .join("\n");

  useEffect(() => {
    if (!authorIds) return;
    fetchUsers(authorIds.split("\n")).catch((error: unknown) => logError(error as Error));
  }, [authorIds, fetchUsers]);

  // A track selected on this page does not stay selected on another page
  useEffect(() => () => setSelectedTrack(null), [id, setSelectedTrack]);

  const { push } = useRouter();

  if (!playlist) return null;

  const isFolderPlaylist = !!playlist.data.folder;
  const isEmpty = playlist.data.tracks.length === 0;

  async function handleDelete() {
    // A failed delete stays on the page and shows its error
    if (await onDeletePlaylist(playlist as Playlist)) push(HOME);
  }

  // Whether the track is the one in the player, from this playlist
  function isCurrentTrack(trackId: string) {
    return playingPlaylist?.meta.id === id && track?.id === trackId;
  }

  // Plays or pauses the track. A paused track goes on from where it
  // stopped. The notes panel then follows playback.
  function handleTrackClick(trackId: string) {
    setSelectedTrack(null);
    const isCurrent = isCurrentTrack(trackId);

    if (isCurrent && audioState === "playing") {
      onPause();
    } else if (isCurrent && audioState === "paused") {
      onResume();
    } else {
      onPlay(id, trackId);
    }
  }

  // On a phone, a tap on a track's notes icon plays the track like a tap on
  // its row, without pausing it when it already plays
  function handleNotesClick(trackId: string) {
    setNotesSettings({ isPanelOpen: true });
    if (isCurrentTrack(trackId) && audioState === "playing") return;
    handleTrackClick(trackId);
  }

  // On a desktop, one click on a track shows its notes in the panel
  function handleSelect(trackId: string) {
    setSelectedTrack({ playlistId: id, trackId });
    setNotesSettings({ isPanelOpen: true });
  }

  // On a desktop, a double click on a track plays it. The playing track
  // keeps playing, and a paused one goes on from where it stopped.
  function handleDoubleClick(trackId: string) {
    setSelectedTrack(null);
    const isCurrent = isCurrentTrack(trackId);
    if (isCurrent && audioState === "paused") {
      onResume();
    } else if (!isCurrent || audioState === "stopped") {
      onPlay(id, trackId);
    }
  }

  return (
    <div className={styles.layout}>
      <div className={styles.content}>
        <div className={styles.header}>
          <PlaylistHeader playlist={playlist} />
          <div className={styles.actions}>
            <span className={styles.notesToggle}>
              <IconButton
                ariaLabel={isNotesOpen ? "Hide notes" : "Show notes"}
                ariaPressed={isNotesOpen}
                onClick={() => setNotesSettings({ isPanelOpen: !isNotesOpen })}
                size={40}
              >
                <NotesIcon size={22} />
              </IconButton>
            </span>
            <ButtonLink href={editPlaylistUrl(id)}>Edit</ButtonLink>
            <ConfirmationButton message="Really Delete?" onClick={handleDelete}>
              Delete
            </ConfirmationButton>
          </div>
        </div>
        {deleteErrorMessage && (
          <div className={styles.error} role="alert">
            {deleteErrorMessage}
          </div>
        )}
        {errorMessage && (
          <div className={styles.error} role="alert">
            {errorMessage}
          </div>
        )}
        {isEmpty && !isFolderPlaylist && (
          <a href={editPlaylistUrl(id)}>
            <div className={styles.empty}>Add Tracks</div>
          </a>
        )}
        {isEmpty && isFolderPlaylist && !isSyncing && !errorMessage && (
          <div className={styles.emptyFolder}>No audio files in this folder</div>
        )}
        {(isLoading || isSyncing) && <Progress />}
        <List
          getKey={(t) => t.id}
          items={playlist.data.tracks}
          itemRenderer={(track, index) => {
            // The replace row under a missing track shows its error message. A
            // folder playlist has no replace row, because its sync removes
            // tracks whose file is gone.
            const isMissing =
              !isFolderPlaylist && track.errorCode === "not_found";
            const row = (
              <Track
                hasChords={!!trackTexts.get(track.id)?.chords}
                hasLyrics={!!trackTexts.get(track.id)?.lyrics}
                hasNote={!!trackTexts.get(track.id)?.note}
                unreadChanges={describeNoteChanges(
                  unreadChanges.get(track.id) ?? [],
                  (accountId) => users?.[accountId]?.name.display_name
                )}
                index={index + 1}
                isSelected={
                  selectedTrack?.playlistId === id && selectedTrack.trackId === track.id
                }
                onClick={handleTrackClick}
                onDoubleClick={handleDoubleClick}
                onNotesClick={isPhone ? handleNotesClick : handleSelect}
                onSelect={isPhone ? undefined : handleSelect}
                showErrorTooltip={!isMissing}
                folder={getPathWithoutFileName(track.path)}
                playlistId={id}
                track={track}
                unheard={unheardTracks.get(track.id)}
              />
            );
  
            return isMissing ? (
              <div className={styles.missingTrack}>
                {row}
                <ReplaceTrack playlist={playlist} track={track} />
              </div>
            ) : (
              row
            );
          }}
        />
      </div>
      <NotesPanel playlistId={id} />
    </div>
  );
}

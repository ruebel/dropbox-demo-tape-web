import { files, users } from "dropbox";

export type MaybeString = string | undefined;

export type FileMeta = files.FileMetadata & {
  // This comes back with the file meta from Dropbox but is not in the type
  ".tag": string;
};

export type ImageMap = Record<string, string>;

// Why a track failed to load, for the app to act on. `error` holds the
// message for the user.
export type TrackErrorCode = "not_found";

export type EnhancedFileMeta = FileMeta & {
  duration?: number;
  error?: string;
  errorCode?: TrackErrorCode;
  isAudioFile: boolean;
  isFolder: boolean;
  isPlaylist: boolean;
  modifiedBy: string;
  path: string;
  type: string;
};

export type PlaylistTrack = EnhancedFileMeta;

// How a folder playlist orders its tracks. "name" keeps them in file name
// order. "custom" keeps the order the user set and adds new files at the end.
export type FolderSort = "name" | "custom";

// The Dropbox folder a folder playlist shows the audio files of
export type PlaylistFolder = {
  // The folder id, so the playlist still works when the folder moves
  id: string;
  // Whether audio files in subfolders, at any depth, are in the playlist too.
  // Playlists saved before this option have no value, which means false.
  includeSubfolders?: boolean;
  // For display only
  path: string;
  sort: FolderSort;
};

// The markdown file with a playlist's track notes and lyrics
export type PlaylistNotes = {
  // The file id, so the notes still work when the file moves
  id: string;
  // For display only
  path: string;
};

// The texts a track can have
export type TrackNoteField = "note" | "lyrics" | "chords";

// One text of a track, and the last save that changed it
export type NoteEntry = {
  text: string;
  // When the text last changed, as an ISO time. Also the entry's version:
  // the app compares it for equality only, never as a time.
  updatedAt: string;
  // The Dropbox account id of the person who last changed the text
  updatedBy: string;
};

export type TrackNotes = Partial<Record<TrackNoteField, NoteEntry>>;

export type PlaylistData = {
  artist: string;
  // Set for a folder playlist, whose tracks come from this folder
  folder?: PlaylistFolder;
  // Which version of each track each person heard: by account id, then by
  // track id, the track's `rev` when they last played it
  heardBy?: Record<string, Record<string, string>>;
  image?: EnhancedFileMeta | undefined;
  // The markdown notes file, set once the playlist has one. `trackNotes`
  // replaces it.
  notes?: PlaylistNotes;
  // Which entries each person saw: by account id, then by entry key (see
  // getEntryKey), the `updatedAt` of the entry when they saw it
  readBy?: Record<string, Record<string, string>>;
  title: string;
  // Each track's texts, by track id. Notes of a track that left the
  // playlist stay, so they come back with the track.
  trackNotes?: Record<string, TrackNotes>;
  tracks: PlaylistTrack[];
};

export type Playlist = {
  data: PlaylistData;
  meta: EnhancedFileMeta;
};

export type UserMap = Record<string, users.BasicAccount>;

// A person who can be tagged in a note
export type Person = { accountId: string; name: string };

// How the side panel's editors show the notes: formatted, or as plain text
export type NotesEditorMode = "preview" | "source";

// Which of the playing track's texts the editor shows
export type NotesTrackMode = TrackNoteField;

export type NotesSettings = {
  editorMode: NotesEditorMode;
  isPanelOpen: boolean;
  // The side panel's width in pixels, as the user last resized it
  panelWidth: number;
  trackMode: NotesTrackMode;
};

export type DTStorage = {
  accessToken?: MaybeString;
  codeVerifier?: MaybeString;
  loading?: boolean;
  notesSettings?: Partial<NotesSettings>;
  playlists?: Playlist[];
  refreshToken?: MaybeString;
  users?: UserMap;
};

export type SortDir = "asc" | "desc";

export type AudioState = "loading" | "paused" | "playing" | "stopped";

export type PlaylistSortType = "artist" | "title" | "modified";

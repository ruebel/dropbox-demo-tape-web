import { DEMO_FILE_EXT } from "@/utils/constants";
import {
  EnhancedFileMeta,
  FileMeta,
  PlaylistTrack,
  SortDir,
  UserMap,
} from "@/utils/types";

export function getModifiedBy(entry: FileMeta) {
  return entry?.sharing_info?.modified_by || "";
}

export function getModifiedUsersFromEntries(entries: FileMeta[]) {
  return Array.from(new Set(entries.map(getModifiedBy))).filter(Boolean);
}

export function getExtension(name: string) {
  // Lowercase so "Song.MP3" and "song.mp3" are the same type. Empty when the
  // name has no extension.
  const dot = name?.lastIndexOf(".") ?? -1;
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function getPathWithoutFileName(path: string) {
  return path?.substring(0, path?.lastIndexOf("/"));
}

/**
 * Returns true if file name is an audio file
 */
export function isAudioFile(name: string) {
  return ["mp3", "m4a", "ovw", "wav"].includes(getExtension(name));
}

// The image types a playlist image can be, by file extension
const IMAGE_TYPES: Record<string, string> = {
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
};

export function isImage(name: string) {
  return Object.hasOwn(IMAGE_TYPES, getExtension(name));
}

/**
 * The MIME type of an image file from its name, or undefined when the
 * extension is not a known image type
 */
export function getImageMimeType(name: string): string | undefined {
  return IMAGE_TYPES[getExtension(name)];
}

export function isFile(entry: FileMeta) {
  return entry[".tag"] === "file";
}

export function isFolder(entry: FileMeta) {
  return entry[".tag"] === "folder";
}

export function isAudioFileOrFolder(entry: FileMeta) {
  return isFolder(entry) || (isFile(entry) && isAudioFile(entry.name));
}

export function isImageOrFolder(entry: FileMeta) {
  return isFolder(entry) || (isFile(entry) && isImage(entry.name));
}

export function isPlaylist(name: string) {
  return getExtension(name) === DEMO_FILE_EXT;
}

/**
 * Transform dropbox file object shape to shape usable by client
 * @param  {Object} file File object shape from dropbox
 * @return {Object}      Transformed file object
 */
export function transformFile(file: FileMeta): EnhancedFileMeta {
  return {
    ...file,
    isAudioFile: isAudioFile(file.name),
    isFolder: file[".tag"] === "folder",
    isPlaylist: isPlaylist(file.name),
    modifiedBy: getModifiedBy(file) || "",
    path: file.path_display || "",
    type: file[".tag"],
  };
}

export function fileMetaHasBeenUpdated(meta: FileMeta, prevMeta: FileMeta) {
  return (
    meta.server_modified !== prevMeta.server_modified ||
    meta.rev !== prevMeta.rev
  );
}

/**
 * Applies fresh Dropbox metadata to a saved playlist track and clears its
 * error. Returns undefined when the track has no error and nothing it stores
 * has changed, so the playlist does not need saving.
 */
export function updateTrackMeta(
  track: PlaylistTrack,
  meta: FileMeta
): PlaylistTrack | undefined {
  const hasChanged =
    fileMetaHasBeenUpdated(meta, track) ||
    // A moved or renamed file keeps its rev but has a new path
    meta.path_lower !== track.path_lower;

  if (!hasChanged && !track.error && !track.errorCode) {
    return undefined;
  }

  return {
    ...track,
    // Link metadata comes back without a ".tag"
    ...transformFile({ ...meta, ".tag": "file" }),
    error: undefined,
    errorCode: undefined,
  };
}

/**
 * Applies fresh Dropbox metadata, by track id, to the tracks whose file
 * changed: a new version, or a new path. Like a folder sync, a changed track
 * keeps its duration and loses its error, because an error about the old
 * file no longer applies. Tracks without metadata stay as they are. Returns
 * undefined when no track changed.
 */
export function applyTrackMetas(
  tracks: PlaylistTrack[],
  metas: Map<string, FileMeta>
): PlaylistTrack[] | undefined {
  let hasChanged = false;
  const next = tracks.map((track) => {
    const meta = metas.get(track.id);
    if (!meta) return track;

    const isChanged =
      fileMetaHasBeenUpdated(meta, track) ||
      // A moved or renamed file keeps its rev but has a new path
      meta.path_lower !== track.path_lower;
    if (!isChanged) return track;

    hasChanged = true;
    return {
      ...track,
      ...transformFile({ ...meta, ".tag": "file" }),
      error: undefined,
      errorCode: undefined,
    };
  });

  return hasChanged ? next : undefined;
}

export function removeExtension(fileName = "") {
  return fileName.substring(0, fileName.lastIndexOf("."));
}

export function sortByTypeAndName(sortDir: SortDir) {
  const dir = sortDir === "asc" ? -1 : 1;
  return function (a: EnhancedFileMeta, b: EnhancedFileMeta) {
    return (
      (a.type !== b.type && (a.type === "folder" || b.type === "folder")
        ? b.type === "folder"
          ? 1
          : -1
        : a.name.localeCompare(b.name)) * dir
    );
  };
}

export function sortByTypeAndModified(sortDir: SortDir) {
  const dir = sortDir === "asc" ? -1 : 1;
  return function (a: EnhancedFileMeta, b: EnhancedFileMeta) {
    return (
      (a.type !== b.type && (a.type === "folder" || b.type === "folder")
        ? b.type === "folder"
          ? 1
          : -1
        : // @ts-expect-error - TS doesn't like the date comparison
          new Date(b.server_modified) - new Date(a.server_modified)) * dir
    );
  };
}

export function sortByTypeAndModifiedBy(sortDir: SortDir, users: UserMap) {
  const dir = sortDir === "asc" ? -1 : 1;
  return function (a: EnhancedFileMeta, b: EnhancedFileMeta) {
    const userA = users[a.modifiedBy];
    const userB = users[b.modifiedBy];
    return (
      (a.type !== b.type && (a.type === "folder" || b.type === "folder")
        ? b.type === "folder"
          ? 1
          : -1
        : userA?.name?.display_name.localeCompare(userB?.name?.display_name)) *
      dir
    );
  };
}

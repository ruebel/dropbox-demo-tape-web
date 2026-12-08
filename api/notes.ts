import { DEMO_FILE_EXT } from "@/utils/constants";
import { isDeleteNotFoundError, isPathNotFoundError } from "@/utils/error";
import { Dropbox, files } from "dropbox";

export const NOTES_FILE_EXT = "md";

// Where a notes file is and which version of it the app read or wrote
export type NotesFileMeta = {
  // The Dropbox file id, which stays the same when the file moves
  id: string;
  // The path as Dropbox shows it, for display only
  path: string;
  // The file's revision. A save sends it, so it fails when someone changed
  // the file since.
  rev: string;
};

export type NotesFile = NotesFileMeta & {
  // When the file last changed in Dropbox, as an ISO time
  modifiedAt: string;
  // The account id of the person who last changed the file. Dropbox reports
  // it only for a file in a shared folder.
  modifiedBy: string | undefined;
  text: string;
};

function toNotesFileMeta(meta: files.FileMetadata): NotesFileMeta {
  return {
    id: meta.id,
    path: meta.path_display ?? meta.name,
    rev: meta.rev,
  };
}

/**
 * Where a playlist's notes file goes by default: next to the playlist file,
 * with the same name. "/Band/Demos.mix" gets "/Band/Demos.md".
 */
export function getDefaultNotesPath(playlistPath: string) {
  const playlistSuffix = `.${DEMO_FILE_EXT}`;
  const base = playlistPath.toLowerCase().endsWith(playlistSuffix)
    ? playlistPath.slice(0, -playlistSuffix.length)
    : playlistPath;
  return `${base}.${NOTES_FILE_EXT}`;
}

/**
 * Downloads a notes file by its id ("id:abc") or path. Returns null when no
 * file is there.
 */
export async function downloadNotes(
  dbx: Dropbox,
  idOrPath: string
): Promise<NotesFile | null> {
  try {
    const { result } = await dbx.filesDownload({ path: idOrPath });
    const { fileBlob, ...meta } = result;
    if (!fileBlob) {
      throw new Error(`No file content for ${meta.path_display}`);
    }

    return {
      ...toNotesFileMeta(meta),
      modifiedAt: meta.server_modified,
      modifiedBy: meta.sharing_info?.modified_by,
      text: await fileBlob.text(),
    };
  } catch (error) {
    if (isPathNotFoundError(error)) return null;
    throw error;
  }
}

/**
 * Uploads markdown text to `path`, which can also be a file id
 */
async function uploadNotes(
  dbx: Dropbox,
  path: string,
  text: string,
  mode: files.WriteMode
) {
  const { result } = await dbx.filesUpload({
    // Fail instead of saving a "conflicted copy" next to the file
    autorename: false,
    contents: text,
    mode,
    // Do not notify users of the change
    mute: true,
    path,
    // A save with an old revision fails, even when the file was deleted since
    strict_conflict: true,
  });

  return toNotesFileMeta(result);
}

/**
 * Creates a notes file. Fails with a path/conflict error when a file is
 * already at the path, so a new file never replaces one.
 */
export function createNotes(dbx: Dropbox, path: string, text: string) {
  return uploadNotes(dbx, path, text, { ".tag": "add" });
}

/**
 * Saves a notes file by its id. Fails with a path/conflict error when the
 * file's revision is no longer `rev`, because someone changed it since it
 * was read, or deleted it.
 */
export function saveNotes(dbx: Dropbox, id: string, text: string, rev: string) {
  return uploadNotes(dbx, id, text, { ".tag": "update", update: rev });
}

/**
 * Deletes a notes file by its id. A file that is already gone is not an
 * error.
 */
export async function deleteNotes(dbx: Dropbox, id: string) {
  try {
    await dbx.filesDeleteV2({ path: id });
  } catch (error) {
    if (!isDeleteNotFoundError(error)) throw error;
  }
}

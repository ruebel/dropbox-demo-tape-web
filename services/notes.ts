import { isDeleteNotFoundError, isPathNotFoundError } from "@/utils/error";
import { Dropbox, files } from "dropbox";

// Where a notes file is and which version of it the app read
export type NotesFileMeta = {
  // The Dropbox file id, which stays the same when the file moves
  id: string;
  // The path as Dropbox shows it, for display only
  path: string;
  // The file's revision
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

import { Dropbox, DropboxResponseError } from "dropbox";
import { afterEach, describe, expect, it, vi } from "vitest";

import { deleteNotes, downloadNotes } from "@/services/notes";

const filesDownload = vi.fn();
const filesDeleteV2 = vi.fn();
const dbx = { filesDeleteV2, filesDownload } as unknown as Dropbox;

const meta = {
  id: "id:notes",
  name: "Demos.md",
  path_display: "/Band/Demos.md",
  rev: "015f1",
  server_modified: "2026-11-20T09:00:00Z",
  sharing_info: { modified_by: "dbid:band", parent_shared_folder_id: "1", read_only: false },
};

function dropboxError(summary: string) {
  return new DropboxResponseError(409, {}, { error_summary: `${summary}/..` });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("downloadNotes", () => {
  it("returns the file's text, id, path, revision, and last change", async () => {
    filesDownload.mockResolvedValue({
      result: { ...meta, fileBlob: new Blob(["## Intro\nA note\n"]) },
    });

    const notes = await downloadNotes(dbx, "id:notes");

    expect(notes).toEqual({
      id: "id:notes",
      modifiedAt: "2026-11-20T09:00:00Z",
      modifiedBy: "dbid:band",
      path: "/Band/Demos.md",
      rev: "015f1",
      text: "## Intro\nA note\n",
    });
    expect(filesDownload).toHaveBeenCalledWith({ path: "id:notes" });
  });

  it("returns null when no file is there", async () => {
    filesDownload.mockRejectedValue(dropboxError("path/not_found"));

    expect(await downloadNotes(dbx, "/Band/Demos.md")).toBeNull();
  });

  it("throws any other error", async () => {
    const error = dropboxError("path/restricted_content");
    filesDownload.mockRejectedValue(error);

    await expect(downloadNotes(dbx, "id:notes")).rejects.toBe(error);
  });

  it("throws when the download has no content", async () => {
    filesDownload.mockResolvedValue({ result: meta });

    await expect(downloadNotes(dbx, "id:notes")).rejects.toThrow(
      "No file content for /Band/Demos.md"
    );
  });
});

describe("deleteNotes", () => {
  it("deletes the file by id", async () => {
    filesDeleteV2.mockResolvedValue({ result: {} });

    await deleteNotes(dbx, "id:notes");

    expect(filesDeleteV2).toHaveBeenCalledWith({ path: "id:notes" });
  });

  it("does not throw when the file is already gone", async () => {
    filesDeleteV2.mockRejectedValue(dropboxError("path_lookup/not_found"));

    await expect(deleteNotes(dbx, "id:notes")).resolves.toBeUndefined();
  });

  it("throws any other error", async () => {
    const error = dropboxError("path_lookup/restricted_content");
    filesDeleteV2.mockRejectedValue(error);

    await expect(deleteNotes(dbx, "id:notes")).rejects.toBe(error);
  });
});

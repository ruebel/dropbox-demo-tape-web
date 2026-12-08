import { Dropbox, DropboxResponseError } from "dropbox";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createNotes,
  deleteNotes,
  downloadNotes,
  getDefaultNotesPath,
  saveNotes,
} from "@/api/notes";

const filesDownload = vi.fn();
const filesUpload = vi.fn();
const filesDeleteV2 = vi.fn();
const dbx = { filesDeleteV2, filesDownload, filesUpload } as unknown as Dropbox;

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

describe("getDefaultNotesPath", () => {
  it("puts the notes file next to the playlist file, with the same name", () => {
    expect(getDefaultNotesPath("/Band/Basement Demos.mix")).toBe(
      "/Band/Basement Demos.md"
    );
  });

  it("ignores the case of the playlist extension", () => {
    expect(getDefaultNotesPath("/Band/Demos.MIX")).toBe("/Band/Demos.md");
  });

  it("adds the extension to a path without the playlist extension", () => {
    expect(getDefaultNotesPath("/Band/Demos")).toBe("/Band/Demos.md");
  });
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

describe("createNotes", () => {
  it("only adds a new file", async () => {
    filesUpload.mockResolvedValue({ result: meta });

    const result = await createNotes(dbx, "/Band/Demos.md", "# Demos\n");

    expect(result).toEqual({ id: "id:notes", path: "/Band/Demos.md", rev: "015f1" });
    expect(filesUpload).toHaveBeenCalledWith({
      autorename: false,
      contents: "# Demos\n",
      mode: { ".tag": "add" },
      mute: true,
      path: "/Band/Demos.md",
      strict_conflict: true,
    });
  });

  it("throws the conflict when a file is already at the path", async () => {
    const error = dropboxError("path/conflict/file");
    filesUpload.mockRejectedValue(error);

    await expect(createNotes(dbx, "/Band/Demos.md", "")).rejects.toBe(error);
  });
});

describe("saveNotes", () => {
  it("updates the file by id, only at the revision it read", async () => {
    filesUpload.mockResolvedValue({ result: { ...meta, rev: "015f2" } });

    const result = await saveNotes(dbx, "id:notes", "New text", "015f1");

    expect(result.rev).toBe("015f2");
    expect(filesUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        autorename: false,
        contents: "New text",
        mode: { ".tag": "update", update: "015f1" },
        path: "id:notes",
        strict_conflict: true,
      })
    );
  });

  it("throws the conflict when the file changed since it was read", async () => {
    const error = dropboxError("path/conflict/file");
    filesUpload.mockRejectedValue(error);

    await expect(saveNotes(dbx, "id:notes", "", "015f1")).rejects.toBe(error);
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

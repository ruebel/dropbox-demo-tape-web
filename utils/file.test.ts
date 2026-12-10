import { describe, expect, it } from "vitest";

import {
  applyTrackMetas,
  getExtension,
  getImageMimeType,
  isAudioFile,
  isImage,
  isPlaylist,
  transformFile,
  updateTrackMeta,
} from "@/utils/file";
import { FileMeta, PlaylistTrack } from "@/utils/types";

const meta = {
  id: "id:abc123",
  name: "Song.mp3",
  path_display: "/Demos/Song.mp3",
  path_lower: "/demos/song.mp3",
  rev: "1",
  server_modified: "2026-10-01T12:00:00Z",
} as FileMeta;

const track: PlaylistTrack = {
  ...transformFile({ ...meta, ".tag": "file" }),
  duration: 192,
};

describe("updateTrackMeta", () => {
  it("returns undefined when nothing changed and there is no error", () => {
    expect(updateTrackMeta(track, meta)).toBeUndefined();
  });

  it("saves the new path of a moved file", () => {
    const moved = {
      ...meta,
      path_display: "/Archive/Song.mp3",
      path_lower: "/archive/song.mp3",
    };

    const updated = updateTrackMeta(track, moved);

    expect(updated?.path_lower).toBe("/archive/song.mp3");
    expect(updated?.path).toBe("/Archive/Song.mp3");
    expect(updated?.duration).toBe(192);
  });

  it("saves a new rev", () => {
    const updated = updateTrackMeta(track, { ...meta, rev: "2" });

    expect(updated?.rev).toBe("2");
  });

  it("clears an error when nothing else changed", () => {
    const updated = updateTrackMeta(
      {
        ...track,
        error: "This file was moved or deleted in Dropbox",
        errorCode: "not_found",
      },
      meta
    );

    expect(updated).toBeDefined();
    expect(updated?.error).toBeUndefined();
    expect(updated?.errorCode).toBeUndefined();
  });
});

describe("getImageMimeType", () => {
  it("returns the type for each playlist image extension", () => {
    expect(getImageMimeType("cover.jpg")).toBe("image/jpeg");
    expect(getImageMimeType("cover.jpeg")).toBe("image/jpeg");
    expect(getImageMimeType("cover.png")).toBe("image/png");
  });

  it("ignores the case of the extension", () => {
    expect(getImageMimeType("COVER.JPG")).toBe("image/jpeg");
  });

  it("returns undefined for other files", () => {
    expect(getImageMimeType("cover.gif")).toBeUndefined();
    expect(getImageMimeType("song.mp3")).toBeUndefined();
  });
});

describe("getExtension", () => {
  it("returns the extension in lowercase", () => {
    expect(getExtension("Song.mp3")).toBe("mp3");
    expect(getExtension("Song.MP3")).toBe("mp3");
    expect(getExtension("Song v2.final.WAV")).toBe("wav");
  });

  it("returns an empty string when the name has no extension", () => {
    expect(getExtension("mp3")).toBe("");
    expect(getExtension("")).toBe("");
  });
});

describe("file types", () => {
  it("ignores the case of the extension", () => {
    expect(isAudioFile("Song.MP3")).toBe(true);
    expect(isImage("Cover.JPG")).toBe(true);
    expect(isPlaylist("Set.MIX")).toBe(true);
  });

  it("does not treat a name without an extension as a type", () => {
    expect(isAudioFile("mp3")).toBe(false);
    expect(isImage("png")).toBe(false);
    expect(isPlaylist("mix")).toBe(false);
  });
});

describe("applyTrackMetas", () => {
  const other: PlaylistTrack = { ...track, id: "id:other" };

  it("returns undefined when no file changed", () => {
    expect(applyTrackMetas([track, other], new Map([[track.id, meta]]))).toBeUndefined();
  });

  it("applies a new version and keeps the other tracks as they are", () => {
    const failed = { ...track, error: "Couldn't play", errorCode: undefined };
    const metas = new Map([[track.id, { ...meta, rev: "2" }]]);

    const updated = applyTrackMetas([failed, other], metas);

    expect(updated?.[0].rev).toBe("2");
    expect(updated?.[0].duration).toBe(192);
    expect(updated?.[0].error).toBeUndefined();
    expect(updated?.[1]).toBe(other);
  });

  it("applies a new path", () => {
    const moved = { ...meta, path_display: "/Archive/Song.mp3", path_lower: "/archive/song.mp3" };

    const updated = applyTrackMetas([track], new Map([[track.id, moved]]));

    expect(updated?.[0].path).toBe("/Archive/Song.mp3");
  });

  it("keeps the error of a track whose file did not change", () => {
    const failed = { ...track, error: "Couldn't play" };

    expect(applyTrackMetas([failed], new Map([[track.id, meta]]))).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";

import { transformFile } from "@/utils/file";
import {
  applyHeardMarks,
  describeUnheard,
  getUnheardKind,
  getUnheardTracks,
  markAddedTracksHeard,
  withHeardBaseline,
} from "@/utils/trackVersions";
import { FileMeta, PlaylistData, PlaylistTrack } from "@/utils/types";

const ME = "dbid:me";
const BAND = "dbid:band";
const INTRO = "id:intro";
const OUTRO = "id:outro";

function makeTrack(id: string, rev: string, modifiedBy = BAND): PlaylistTrack {
  const meta = {
    ".tag": "file",
    id,
    name: `${id}.mp3`,
    path_lower: `/demos/${id}.mp3`,
    rev,
    server_modified: "2026-12-01T10:00:00Z",
    sharing_info: { modified_by: modifiedBy, parent_shared_folder_id: "1", read_only: false },
  } as FileMeta;
  return transformFile(meta);
}

function makeData(extra: Partial<PlaylistData> = {}): PlaylistData {
  return {
    artist: "Artist",
    title: "Basement Demos",
    tracks: [makeTrack(INTRO, "2"), makeTrack(OUTRO, "5")],
    ...extra,
  };
}

describe("getUnheardKind", () => {
  it("finds nothing unheard for a person without a record", () => {
    const data = makeData();

    expect(getUnheardKind(data, ME, data.tracks[0])).toBeNull();
  });

  it("calls a track new when the person has no mark for it", () => {
    const data = makeData({ heardBy: { [ME]: { [OUTRO]: "5" } } });

    expect(getUnheardKind(data, ME, data.tracks[0])).toBe("new");
  });

  it("calls a track updated when the person heard another version", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "1" } } });

    expect(getUnheardKind(data, ME, data.tracks[0])).toBe("updated");
  });

  it("finds nothing unheard when the person heard the current version", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "2" } } });

    expect(getUnheardKind(data, ME, data.tracks[0])).toBeNull();
  });

  it("never calls the person's own upload or a file without an uploader unheard", () => {
    const data = makeData({
      heardBy: { [ME]: {} },
      tracks: [makeTrack(INTRO, "2", ME), makeTrack(OUTRO, "5", "")],
    });

    expect(getUnheardKind(data, ME, data.tracks[0])).toBeNull();
    expect(getUnheardKind(data, ME, data.tracks[1])).toBeNull();
  });
});

describe("getUnheardTracks", () => {
  it("lists only the unheard tracks, with their kind", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "1", [OUTRO]: "5" } } });

    expect(getUnheardTracks(data, ME)).toEqual(new Map([[INTRO, "updated"]]));
  });
});

describe("applyHeardMarks", () => {
  it("adds a mark for the current version of a track", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "1", [OUTRO]: "5" } } });

    expect(applyHeardMarks(data, ME, { [INTRO]: "2" })?.heardBy).toEqual({
      [ME]: { [INTRO]: "2", [OUTRO]: "5" },
    });
  });

  it("drops a mark for a version that is no longer current", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "1", [OUTRO]: "5" } } });

    expect(applyHeardMarks(data, ME, { [INTRO]: "0" })).toBeUndefined();
  });

  it("drops marks for tracks that left the playlist", () => {
    const data = makeData({
      heardBy: { [ME]: { [INTRO]: "2", "id:gone": "9", [OUTRO]: "5" } },
    });

    expect(applyHeardMarks(data, ME, {})?.heardBy).toEqual({
      [ME]: { [INTRO]: "2", [OUTRO]: "5" },
    });
  });

  it("starts a person's first record with every track heard", () => {
    const data = makeData({ heardBy: { [BAND]: { [INTRO]: "1" } } });

    expect(applyHeardMarks(data, ME, {})?.heardBy).toEqual({
      [BAND]: { [INTRO]: "1" },
      [ME]: { [INTRO]: "2", [OUTRO]: "5" },
    });
  });

  it("returns undefined when nothing changed", () => {
    const data = makeData({ heardBy: { [ME]: { [INTRO]: "2", [OUTRO]: "5" } } });

    expect(applyHeardMarks(data, ME, { [INTRO]: "2" })).toBeUndefined();
  });
});

describe("withHeardBaseline", () => {
  it("gives a person without a record one with every track heard", () => {
    expect(withHeardBaseline(makeData(), ME)?.heardBy).toEqual({
      [ME]: { [INTRO]: "2", [OUTRO]: "5" },
    });
  });

  it("returns undefined for a person with a record", () => {
    const data = makeData({ heardBy: { [ME]: {} } });

    expect(withHeardBaseline(data, ME)).toBeUndefined();
  });
});

describe("markAddedTracksHeard", () => {
  const before = makeData({ heardBy: { [ME]: { [INTRO]: "2" } }, tracks: [makeTrack(INTRO, "2")] });

  it("marks the tracks the edit added as heard by the person", () => {
    const after = { ...before, tracks: [...before.tracks, makeTrack(OUTRO, "5")] };

    expect(markAddedTracksHeard(before, after, ME).heardBy).toEqual({
      [ME]: { [INTRO]: "2", [OUTRO]: "5" },
    });
  });

  it("returns the data as it is when the edit added no track", () => {
    const after = { ...before, title: "Renamed" };

    expect(markAddedTracksHeard(before, after, ME)).toBe(after);
  });

  it("returns the data as it is before the person is known", () => {
    const after = { ...before, tracks: [...before.tracks, makeTrack(OUTRO, "5")] };

    expect(markAddedTracksHeard(before, after, undefined)).toBe(after);
  });
});

describe("describeUnheard", () => {
  const now = new Date("2026-12-10T12:00:00Z");

  it("names the uploader and the day for a new track and a new version", () => {
    expect(describeUnheard("new", "Sam Lee", "2026-12-09T10:00:00Z", now)).toBe(
      "New track uploaded by Sam Lee on Dec 9"
    );
    expect(describeUnheard("updated", "Sam Lee", "2026-12-09T10:00:00Z", now)).toBe(
      "New version updated by Sam Lee on Dec 9"
    );
  });

  it("says someone without a known name, and the year when it is not this year", () => {
    expect(describeUnheard("new", undefined, "2025-03-03T10:00:00Z", now)).toBe(
      "New track uploaded by someone on Mar 3, 2025"
    );
  });
});

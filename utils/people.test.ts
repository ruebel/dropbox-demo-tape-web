import { users } from "dropbox";
import { describe, expect, it } from "vitest";

import { getPlaylistPeopleIds, mergePeople } from "@/utils/people";
import { Playlist, PlaylistTrack, UserMap } from "@/utils/types";

function file(modifiedBy: string) {
  return {
    modifiedBy,
    sharing_info: modifiedBy ? { modified_by: modifiedBy, read_only: false } : undefined,
  } as unknown as PlaylistTrack;
}

function account(id: string, name: string) {
  return { account_id: id, name: { display_name: name } } as users.BasicAccount;
}

describe("getPlaylistPeopleIds", () => {
  it("lists each person who changed a file, wrote a note, or read the notes", () => {
    const playlist = {
      data: {
        artist: "",
        readBy: { "dbid:reader": {}, "dbid:sam": {} },
        title: "Demos",
        trackNotes: {
          "id:a": {
            lyrics: { text: "La", updatedAt: "2026-12-01T00:00:00Z", updatedBy: "dbid:writer" },
            note: { text: "Hi", updatedAt: "2026-12-01T00:00:00Z", updatedBy: "dbid:sam" },
          },
        },
        tracks: [file("dbid:alex"), file(""), file("dbid:sam")],
      },
      meta: file("dbid:sam"),
    } as unknown as Playlist;

    expect(getPlaylistPeopleIds(playlist).sort()).toEqual([
      "dbid:alex",
      "dbid:reader",
      "dbid:sam",
      "dbid:writer",
    ]);
  });
});

describe("mergePeople", () => {
  const USERS: UserMap = {
    "dbid:alex": account("dbid:alex", "Alex"),
    "dbid:sam": account("dbid:sam", "Sam (old name)"),
  };

  it("lists members and known people once each, sorted by name", () => {
    const members = [{ accountId: "dbid:sam", name: "Sam Lee" }];

    expect(mergePeople(members, ["dbid:sam", "dbid:alex"], USERS)).toEqual([
      { accountId: "dbid:alex", name: "Alex" },
      { accountId: "dbid:sam", name: "Sam Lee" },
    ]);
  });

  it("leaves out people whose name is not known yet", () => {
    expect(mergePeople([], ["dbid:alex", "dbid:new"], USERS)).toEqual([
      { accountId: "dbid:alex", name: "Alex" },
    ]);
  });
});

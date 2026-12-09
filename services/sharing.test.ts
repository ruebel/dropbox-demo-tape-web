import { Dropbox } from "dropbox";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getFolderMembers } from "@/services/sharing";

const sharingListFolderMembers = vi.fn();
const sharingListFolderMembersContinue = vi.fn();
const dbx = {
  sharingListFolderMembers,
  sharingListFolderMembersContinue,
} as unknown as Dropbox;

function member(accountId: string, name: string) {
  return {
    access_type: { ".tag": "editor" },
    user: { account_id: accountId, display_name: name, email: "", same_team: false },
  };
}

describe("getFolderMembers", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lists each member with their name, across pages", async () => {
    sharingListFolderMembers.mockResolvedValue({
      result: { cursor: "next", groups: [], invitees: [], users: [member("dbid:sam", "Sam Lee")] },
    });
    sharingListFolderMembersContinue.mockResolvedValue({
      result: { groups: [], invitees: [], users: [member("dbid:alex", "Alex")] },
    });

    const members = await getFolderMembers(dbx, "123");

    expect(sharingListFolderMembers).toHaveBeenCalledWith({ shared_folder_id: "123" });
    expect(sharingListFolderMembersContinue).toHaveBeenCalledWith({ cursor: "next" });
    expect(members).toEqual([
      { accountId: "dbid:sam", name: "Sam Lee" },
      { accountId: "dbid:alex", name: "Alex" },
    ]);
  });
});

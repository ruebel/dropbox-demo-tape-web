import { Dropbox } from "dropbox";

import { Person } from "@/utils/types";

/**
 * The people who are members of a shared folder, with their names. Leaves
 * out groups and people who have not accepted the invite yet. Needs the
 * "sharing.read" scope.
 */
export async function getFolderMembers(dbx: Dropbox, sharedFolderId: string) {
  let page = (await dbx.sharingListFolderMembers({ shared_folder_id: sharedFolderId }))
    .result;
  const members = [...page.users];

  while (page.cursor) {
    page = (await dbx.sharingListFolderMembersContinue({ cursor: page.cursor })).result;
    members.push(...page.users);
  }

  return members.map(
    ({ user }): Person => ({ accountId: user.account_id, name: user.display_name })
  );
}

import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UpdatedBy } from "@/components/UpdatedBy/UpdatedBy";
import { usersAtom } from "@/state/users";
import { UserMap } from "@/utils/types";

const SAM = "dbid:sam";
// Local time, with no time zone, so the expected text is the same anywhere
const UPDATED_AT = "2026-12-09T15:04:00";
const PHOTO = "https://dl-web.dropbox.com/account_photo/get/sam.jpg";

function renderUpdatedBy(
  accountId: string | undefined,
  { photo = PHOTO, updatedAt = UPDATED_AT }: { photo?: string; updatedAt?: string } = {}
) {
  const store = createStore();
  store.set(usersAtom, {
    [SAM]: {
      account_id: SAM,
      name: { abbreviated_name: "SL", display_name: "Sam Lee" },
      profile_photo_url: photo,
    },
  } as unknown as UserMap);
  return render(
    <Provider store={store}>
      <UpdatedBy accountId={accountId} updatedAt={updatedAt} />
    </Provider>
  );
}

function getTooltipTexts() {
  return screen.queryAllByRole("tooltip", { hidden: true }).map((tooltip) => tooltip.textContent);
}

describe("UpdatedBy", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00"), toFake: ["Date"] });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the day, with the full time in the date's tooltip", () => {
    renderUpdatedBy(SAM);

    const date = screen.getByText("Dec 9");
    expect(date.querySelector('[role="tooltip"]')?.textContent).toBe(
      "Wed, Dec 9, 2026 at 3:04 PM"
    );
  });

  it("adds the year to a day in an earlier year", () => {
    renderUpdatedBy(SAM, { updatedAt: "2025-03-02T09:30:00" });

    expect(screen.getByText("Mar 2, 2025")).toBeTruthy();
  });

  it("shows the avatar of who made the change, with their name in its tooltip", () => {
    renderUpdatedBy(SAM);

    expect(screen.getByRole("img", { hidden: true, name: "Sam Lee" })).toBeTruthy();
    expect(getTooltipTexts()[0]).toBe("Updated by Sam Lee");
  });

  it("shows the avatar before the date", () => {
    renderUpdatedBy(SAM);

    const avatar = screen.getByRole("img", { hidden: true, name: "Sam Lee" });
    const date = screen.getByText("Dec 9");
    expect(avatar.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows initials for a person without a photo", () => {
    renderUpdatedBy(SAM, { photo: "" });

    expect(screen.queryByRole("img", { hidden: true })).toBeNull();
    expect(screen.getByText("SL")).toBeTruthy();
  });

  it("hides the date and avatar from screen readers and gives them one sentence", () => {
    const { container } = renderUpdatedBy(SAM);

    const hidden = container.querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(2);
    expect(screen.getByText("Updated by Sam Lee on Dec 9")).toBeTruthy();
  });

  it("shows only the date when who made the change is not known", () => {
    renderUpdatedBy("dbid:unknown");

    expect(screen.queryByRole("img", { hidden: true })).toBeNull();
    expect(getTooltipTexts()).toEqual(["Wed, Dec 9, 2026 at 3:04 PM"]);
    expect(screen.getByText("Updated on Dec 9")).toBeTruthy();
  });

  it("shows only the date when the change has no account id", () => {
    renderUpdatedBy(undefined);

    expect(getTooltipTexts()).toEqual(["Wed, Dec 9, 2026 at 3:04 PM"]);
    expect(screen.getByText("Updated on Dec 9")).toBeTruthy();
  });

  it("lines up its tooltips with the right edge of their anchors", () => {
    renderUpdatedBy(SAM);

    for (const tooltip of screen.getAllByRole("tooltip", { hidden: true })) {
      expect(tooltip.className).toContain("alignEnd");
    }
  });
});

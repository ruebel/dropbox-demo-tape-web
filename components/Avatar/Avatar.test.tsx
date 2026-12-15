import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Avatar } from "@/components/Avatar/Avatar";

const URL = "https://dl-web.dropbox.com/account_photo/get/sam.jpg";

describe("Avatar", () => {
  afterEach(cleanup);

  it("shows the photo, named for the person", () => {
    render(<Avatar initials="SL" name="Sam Lee" size={20} url={URL} />);

    expect(screen.getByRole("img", { name: "Sam Lee" })).toBeTruthy();
    expect(screen.queryByText("SL")).toBeNull();
  });

  it("shows the initials when there is no photo", () => {
    render(<Avatar initials="SL" name="Sam Lee" size={20} url={undefined} />);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("SL")).toBeTruthy();
  });

  it("shows the initials when the photo fails to load", () => {
    render(<Avatar initials="SL" name="Sam Lee" size={20} url={URL} />);

    fireEvent.error(screen.getByRole("img"));

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("SL")).toBeTruthy();
  });

  it("sizes the circle and the initials from size", () => {
    const { container } = render(
      <Avatar initials="SL" name="Sam Lee" size={20} url={undefined} />
    );

    const circle = container.firstElementChild as HTMLElement;
    expect(circle.style.width).toBe("20px");
    expect(circle.style.height).toBe("20px");
    expect(circle.style.fontSize).toBe("8px");
  });
});

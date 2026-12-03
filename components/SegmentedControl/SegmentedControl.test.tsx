import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SegmentedControl } from "@/components/SegmentedControl/SegmentedControl";

const options = [
  { label: "Preview", value: "preview" },
  { label: "Source", value: "source" },
] as const;

describe("SegmentedControl", () => {
  afterEach(() => {
    cleanup();
  });

  it("names the group and marks the picked option", () => {
    render(
      <SegmentedControl
        ariaLabel="Editor mode"
        onChange={vi.fn()}
        options={[...options]}
        value="source"
      />
    );

    expect(screen.getByRole("group", { name: "Editor mode" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Source" }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: "Preview" }).getAttribute("aria-pressed")
    ).toBe("false");
  });

  it("reports the option the user picks", () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        ariaLabel="Editor mode"
        onChange={onChange}
        options={[...options]}
        value="preview"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Source" }));

    expect(onChange).toHaveBeenCalledWith("source");
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Menu } from "@/components/Menu/Menu";

// A button that opens the menu, and text outside both
function MenuWithAnchor({ onClose, onLogout }: { onClose: () => void; onLogout: () => void }) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={anchorRef}>Account</button>
      <p>Outside</p>
      <Menu
        anchorRef={anchorRef}
        items={[{ label: "Log out", onClick: onLogout }]}
        onClose={onClose}
        position={new DOMRect(0, 0, 36, 36)}
      />
    </>
  );
}

function renderMenu() {
  const onClose = vi.fn();
  const onLogout = vi.fn();
  render(<MenuWithAnchor onClose={onClose} onLogout={onLogout} />);
  return { onClose, onLogout };
}

describe("Menu", () => {
  afterEach(cleanup);

  it("closes for a press outside the menu and its button", () => {
    const { onClose } = renderMenu();

    fireEvent.pointerDown(screen.getByText("Outside"));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open for a press on an item, and runs the item", () => {
    const { onClose, onLogout } = renderMenu();

    const item = screen.getByRole("menuitem", { name: "Log out" });
    fireEvent.pointerDown(item);
    fireEvent.click(item);

    expect(onClose).not.toHaveBeenCalled();
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("leaves a press on its button to the button's own click", () => {
    const { onClose } = renderMenu();

    fireEvent.pointerDown(screen.getByRole("button", { name: "Account" }));

    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes for Escape", () => {
    const { onClose } = renderMenu();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open for other keys", () => {
    const { onClose } = renderMenu();

    fireEvent.keyDown(document, { key: "Enter" });

    expect(onClose).not.toHaveBeenCalled();
  });

  it("stops listening once it closes", () => {
    const { onClose } = renderMenu();

    cleanup();
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
  });
});

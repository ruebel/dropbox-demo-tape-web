import { RefObject, useEffect, useRef } from "react";
import styles from "./menu.module.css";

type MenuItem = {
  label: string;
  onClick: () => void;
};

type MenuProps = {
  // The button that opens the menu. A press on it is not an outside press,
  // so the button's own click can close the menu.
  anchorRef: RefObject<HTMLElement | null>;
  items: MenuItem[];
  // Called for a press outside the menu and its button, or for Escape
  onClose: () => void;
  position: DOMRect;
};

export function Menu({ anchorRef, items, onClose, position }: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) {
        return;
      }
      onClose();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [anchorRef, onClose]);

  return (
    <div
      className={styles.menuWrapper}
      ref={menuRef}
      style={{
        top: position.bottom,
        left: position.x + position.width,
      }}
    >
      <ul className={styles.menu} role="menu">
        {items.map((item, index) => (
          <li
            className={styles.menuItem}
            key={index}
            role="menuitem"
            onClick={item.onClick}
          >
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

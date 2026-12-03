import { KeyboardEvent, PointerEvent, useRef } from "react";
import styles from "./notesPanel.module.css";

// How much one arrow key press changes the width
const KEYBOARD_STEP = 20;

type ResizeHandleProps = {
  ariaLabel: string;
  max: number;
  min: number;
  // Called with each new width while the user drags
  onChange: (width: number) => void;
  // Called with the final width when a drag or a key press ends
  onCommit: (width: number) => void;
  // Called on a double-click
  onReset: () => void;
  width: number;
};

/**
 * A handle on the left edge of a panel on the right of the page. Dragging it
 * left makes the panel wider. The left and right arrow keys do the same.
 */
export function ResizeHandle({
  ariaLabel,
  max,
  min,
  onChange,
  onCommit,
  onReset,
  width,
}: ResizeHandleProps) {
  // Where the drag started, or null when there is no drag
  const dragRef = useRef<{ startX: number; startWidth: number; width: number } | null>(
    null
  );

  const clamp = (value: number) => Math.min(Math.max(value, min), max);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    // Stops the browser from selecting text during the drag
    event.preventDefault();
    // Keeps the drag going when the pointer leaves the handle
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { startWidth: width, startX: event.clientX, width };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;

    drag.width = clamp(drag.startWidth + drag.startX - event.clientX);
    onChange(drag.width);
  }

  function handlePointerEnd() {
    const drag = dragRef.current;
    if (!drag) return;

    dragRef.current = null;
    onCommit(drag.width);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const change =
      event.key === "ArrowLeft"
        ? KEYBOARD_STEP
        : event.key === "ArrowRight"
          ? -KEYBOARD_STEP
          : 0;
    if (!change) return;

    event.preventDefault();
    onCommit(clamp(width + change));
  }

  return (
    <div
      aria-label={ariaLabel}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={width}
      className={styles.resizeHandle}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      onLostPointerCapture={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      role="separator"
      tabIndex={0}
    />
  );
}

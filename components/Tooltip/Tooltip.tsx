import { PropsWithChildren } from "react";
import { styleArray } from "@/utils/style";
import styles from "./tooltip.module.css";

type TooltipProps = PropsWithChildren<{
  // Lines the tooltip up with the anchor's left edge ("start", the default)
  // or right edge ("end"). Use "end" for an anchor near the right edge of
  // the screen, so the tooltip opens to the left.
  align?: "start" | "end";
  // Point the described element at this with aria-describedby
  id: string;
}>;

/**
 * A tooltip above its anchor, lined up with one edge of the anchor. The
 * anchor needs `position: relative`. Hidden until an ancestor sets
 * `--tooltip-display: block`, so the parent decides what shows it, for
 * example `.row:hover { --tooltip-display: block; }`.
 */
export function Tooltip({ align = "start", children, id }: TooltipProps) {
  return (
    <span
      className={styleArray([styles.tooltip, align === "end" && styles.alignEnd])}
      id={id}
      role="tooltip"
    >
      {children}
    </span>
  );
}

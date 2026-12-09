import { styleArray } from "@/utils/style";
import { ReactNode } from "react";
import styles from "./segmentedControl.module.css";

type SegmentedControlOption<T extends string> = {
  label: ReactNode;
  value: T;
};

type SegmentedControlProps<T extends string> = {
  // Names the group for screen readers, such as "Editor mode"
  ariaLabel: string;
  // Fills the width of its row, with taller buttons that are easy to tap
  isFullWidth?: boolean;
  onChange: (value: T) => void;
  options: SegmentedControlOption<T>[];
  value: T;
};

/**
 * A row of buttons where one is picked, such as "Preview | Source"
 */
export function SegmentedControl<T extends string>({
  ariaLabel,
  isFullWidth = false,
  onChange,
  options,
  value,
}: SegmentedControlProps<T>) {
  return (
    <div
      aria-label={ariaLabel}
      className={styleArray([styles.group, isFullWidth && styles.fullWidth])}
      role="group"
    >
      {options.map((option) => (
        <button
          aria-pressed={option.value === value}
          className={styles.option}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

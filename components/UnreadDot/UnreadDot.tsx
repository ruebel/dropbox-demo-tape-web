import styles from "./unreadDot.module.css";

type UnreadDotProps = {
  // What screen readers hear after the label, after a comma
  label?: string;
};

/**
 * A small dot after a label, for text with changes the user has not seen.
 * Screen readers hear ", unread" after the label, or `label` in its place.
 */
export function UnreadDot({ label = "unread" }: UnreadDotProps) {
  return (
    <>
      <span aria-hidden="true" className={styles.dot} />
      <span className={styles.visuallyHidden}>, {label}</span>
    </>
  );
}

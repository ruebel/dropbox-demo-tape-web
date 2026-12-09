import styles from "./unreadDot.module.css";

/**
 * A small dot after a label, for text with changes the user has not seen.
 * Screen readers hear ", unread" after the label.
 */
export function UnreadDot() {
  return (
    <>
      <span aria-hidden="true" className={styles.dot} />
      <span className={styles.visuallyHidden}>, unread</span>
    </>
  );
}

import { useSyncExternalStore } from "react";

// The screens where the notes panel is hidden (see .panel in
// components/NotesPanel/notesPanel.module.css)
const PHONE_QUERY = "(max-width: 768px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia?.(PHONE_QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

/**
 * Whether the screen is a phone's, where the CSS hides the notes panel
 */
export function useIsPhone() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(PHONE_QUERY).matches ?? false,
    () => false
  );
}

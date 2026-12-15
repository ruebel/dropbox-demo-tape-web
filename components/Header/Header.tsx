"use client";

import { useDropboxLogout } from "@/hooks/useDropboxLogout";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar/Avatar";
import { Menu } from "@/components/Menu/Menu";
import { ArrowLeftIcon } from "@/components/icons/ArrowLeftIcon";
import { TapeIcon } from "@/components/icons/TapeIcon";
import { useCacheSync } from "@/hooks/useCacheSync";
import { useDropboxAuth } from "@/hooks/useDropboxAuth";
import { isAuthenticatedAtom, isStorageLoadingAtom } from "@/state/dropbox";
import { currentUserAtom } from "@/state/users";
import { getBackUrl } from "@/utils/url";
import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import styles from "./header.module.css";

export function Header() {
  const [menuPosition, setMenuPosition] = useState<DOMRect | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // The same function each render, so the menu keeps its listeners
  const closeMenu = useCallback(() => setMenuPosition(null), []);
  const onLogout = useDropboxLogout();
  const currentUser = useAtomValue(currentUserAtom);
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);
  const path = usePathname();
  const { isPending } = useDropboxAuth();
  const isStorageLoading = useAtomValue(isStorageLoadingAtom);
  useCacheSync();

  // Redirect to auth page if not authenticated
  useEffect(() => {
    if (
      !isAuthenticated &&
      !isPending &&
      !isStorageLoading &&
      path !== "/auth"
    ) {
      redirect(`/auth?redirect=${path}`);
    }
  }, [path, isAuthenticated, isPending, isStorageLoading]);

  return (
    <nav className={styles.header}>
      <Link href={getBackUrl(path)}>
        <div className={styles.inner}>
          {path === "/" || path === "/auth" ? (
            <span className={styles.logo}>
              <TapeIcon size={36} />
            </span>
          ) : (
            <ArrowLeftIcon size={36} />
          )}
          <h1 className={styles.title}>Demo Tape</h1>
        </div>
      </Link>
      <span />
      <button
        className={styles.menuButton}
        ref={menuButtonRef}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setMenuPosition((value) => (value ? null : rect));
        }}
      >
        <Avatar
          initials={currentUser?.name.abbreviated_name}
          name={currentUser?.name.display_name}
          size={36}
          url={currentUser?.profile_photo_url}
        />
      </button>
      {menuPosition && (
        <Menu
          anchorRef={menuButtonRef}
          items={[
            {
              label: "Log out",
              onClick: onLogout,
            },
          ]}
          onClose={closeMenu}
          position={menuPosition}
        />
      )}
    </nav>
  );
}

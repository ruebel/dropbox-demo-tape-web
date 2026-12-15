import { Avatar } from "@/components/Avatar/Avatar";
import { Tooltip } from "@/components/Tooltip/Tooltip";
import { userByIdAtom } from "@/state/users";
import { formatDay } from "@/utils/noteChanges";
import { format } from "date-fns/format";
import { useAtomValue } from "jotai";
import { useId } from "react";
import styles from "./updatedBy.module.css";

type UpdatedByProps = {
  // Who made the change. With no known user, only the date shows.
  accountId: string | undefined;
  // When the change was made, as an ISO date string
  updatedAt: string;
};

/**
 * The avatar of who made a change, then the day of it, such as "Dec 9".
 * Hovering the date shows the full time, and hovering the avatar shows the
 * person's name. Screen readers get one sentence instead: "Updated by Sam
 * Lee on Dec 9".
 */
export function UpdatedBy({ accountId, updatedAt }: UpdatedByProps) {
  const user = useAtomValue(userByIdAtom(accountId ?? ""));
  const dateTooltipId = useId();
  const avatarTooltipId = useId();
  const date = new Date(updatedAt);
  const day = formatDay(date, new Date());
  const name = user?.name.display_name;

  return (
    <span className={styles.updatedBy}>
      {/* Shown on hover. Screen readers get the text below. */}
      {user && (
        <span aria-hidden="true" className={styles.avatar}>
          <Avatar
            initials={user.name.abbreviated_name}
            name={name}
            size={20}
            url={user.profile_photo_url}
          />
          <Tooltip align="end" id={avatarTooltipId}>
            Updated by {name}
          </Tooltip>
        </span>
      )}
      {/* The same width for every date, so the avatars line up */}
      <span aria-hidden="true" className={styles.date}>
        <span className={styles.dateText}>
          {day}
          <Tooltip align="end" id={dateTooltipId}>
            {format(date, "EEE, MMM d, yyyy 'at' h:mm a")}
          </Tooltip>
        </span>
      </span>
      <span className={styles.visuallyHidden}>
        {name ? `Updated by ${name} on ${day}` : `Updated on ${day}`}
      </span>
    </span>
  );
}

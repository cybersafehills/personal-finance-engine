// Counts on the top bar. Inbox counts what waits for a decision and the bell counts
// unread notifications, side by side, so nothing is counted twice.

/** "99+" above 99, nothing at 0. */
export function badgeText(count: number): string | null {
  if (count <= 0) return null;
  return count > 99 ? "99+" : String(count);
}

/** Same sentence the web gives its Inbox link. */
export function inboxAccessibilityLabel(count: number): string {
  const t = getMessages().activity.inbox;
  if (count <= 0) return t.badge;
  return t.badgeCount(count);
}import { getMessages } from "@/i18n/messages";


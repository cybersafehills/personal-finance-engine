import type { ReactNode } from "react";
import { isProfilePhotoSharingEnabled } from "../../lib/transfer-photos/core";
import { SenderPhotosProvider } from "./SenderPhotos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Wraps a list of transactions so its incoming rows can show a sender avatar.
 * Renders the children untouched, and asks for nothing, unless the feature is
 * on and the list has an incoming row.
 */
export function SenderPhotosScope({
  transactions,
  children,
}: {
  transactions: readonly { id: string; direction: string }[];
  children: ReactNode;
}) {
  if (!isProfilePhotoSharingEnabled(process.env)) return <>{children}</>;
  const ids = transactions
    .filter((t) => t.direction === "in" && UUID.test(t.id))
    .map((t) => t.id)
    .slice(0, 100);
  if (ids.length === 0) return <>{children}</>;
  return <SenderPhotosProvider ids={ids}>{children}</SenderPhotosProvider>;
}

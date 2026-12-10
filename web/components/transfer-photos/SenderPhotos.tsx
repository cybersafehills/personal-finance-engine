"use client";

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import {
  fetchSenderPhotos,
  type SenderPhotosResult,
  type SenderSlot,
} from "../../app/transactions/sender-photos-actions";
import { DEFAULT_AVATAR } from "../../lib/profile/avatar";
import { Avatar } from "../profile/Avatar";

const Slots = createContext<Record<string, SenderSlot> | null>(null);

/**
 * Loads the sender photos for the incoming rows below it, apart from the page:
 * the rows render first and an avatar appears when the answer arrives, so a slow
 * or failed photo request never holds them back. Held in memory only - nothing
 * is written to browser storage - and asked again on every page load.
 */
export function SenderPhotosProvider({ ids, children }: { ids: string[]; children: ReactNode }) {
  const key = ids.join(",");
  const [state, setState] = useState<{ key: string; result: SenderPhotosResult } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchSenderPhotos(key.split(","))
      .catch((): SenderPhotosResult => ({ enabled: false, slots: {} }))
      .then((result) => {
        if (active) setState({ key, result });
      });
    return () => {
      active = false;
    };
  }, [key]);

  const slots = useMemo(
    () => (state && state.key === key && state.result.enabled ? state.result.slots : null),
    [state, key],
  );
  return <Slots.Provider value={slots}>{children}</Slots.Provider>;
}

export function useSenderSlot(transactionId: string): SenderSlot | null {
  return useContext(Slots)?.[transactionId] ?? null;
}

/** The shared photo, or the usual initials. Nothing at all for a row with no sender. */
export function SenderAvatar({
  transactionId,
  fallbackName,
  size = 36,
}: {
  transactionId: string;
  fallbackName: string;
  size?: number;
}) {
  const slot = useSenderSlot(transactionId);
  if (!slot) return null;
  return (
    <Avatar
      name={slot.name ?? fallbackName}
      size={size}
      avatar={slot.photo ? { ...DEFAULT_AVATAR, kind: "photo", path: "shared" } : DEFAULT_AVATAR}
      photoUrl={slot.photo}
    />
  );
}

/** "From <profile name>", only while the sender's name is shared and differs from the row's own. */
export function SenderFrom({
  transactionId,
  rowName,
}: {
  transactionId: string;
  rowName: string;
}) {
  const slot = useSenderSlot(transactionId);
  if (!slot?.name || slot.name.toLowerCase() === rowName.toLowerCase()) return null;
  return <span className="truncate">From {slot.name}</span>;
}

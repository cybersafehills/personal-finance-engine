import { useState } from "react";

import { MenuGroup, MenuRow } from "@/features/settings/MenuUI";
import { pushOffered } from "@/features/push/push";
import { useQuery } from "@/hooks/useQuery";

import {
  getEngagementSettings,
  nextPrivacy,
  steppedQuietTime,
  PRIVACY_HINT,
  PRIVACY_LABEL,
  updateEngagementSettings,
  type EngagementPatch,
} from "./engagement-settings";

/** Tips, Fold, lock-screen privacy and quiet hours. Security and payment alerts are not affected by these. */
export function EngagementSettings() {
  const { data, error, refresh } = useQuery(getEngagementSettings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(patch: EngagementPatch) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await updateEngagementSettings(patch);
      refresh();
    } catch {
      setMessage("Couldn't save that. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const s = data;
  const disabled = busy || s === null;
  return (
    <>
      <MenuGroup
        title="Tips and reminders"
        footer={message ?? error ?? `Optional tips and check-ins. ${pushOffered ? "Security and payment alerts always reach you." : "Security and payment notices always appear in your inbox."}${s?.quietHoursEnabled ? " Tap a time to move it by an hour (" + s.timezone + ")." : ""}`}
      >
        <MenuRow icon="bell" label="Tips and reminders" toggle={!!s?.engagementEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ engagementEnabled: next })} />
        {pushOffered ? <MenuRow icon="bell" label="Send tips to this phone" toggle={!!s?.engagementPushEnabled}
          toggleDisabled={disabled || !s?.engagementEnabled}
          onToggle={(next) => save({ engagementPushEnabled: next })} /> : null}
        <MenuRow icon="bell" label="Fold's friendly notes" toggle={!!s?.foldEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ foldEnabled: next })} />
        <MenuRow icon="bell" label="Quiet hours" toggle={!!s?.quietHoursEnabled} toggleDisabled={disabled}
          onToggle={(next) => save({ quietHoursEnabled: next })} />
        {/* Rows directly in the group, not in a fragment, so each gets its divider. */}
        {s?.quietHoursEnabled ? <MenuRow icon="bell" label="Quiet hours start" value={s.quietStart}
          onPress={!busy ? () => save({ quietStart: steppedQuietTime(s.quietStart, s.quietEnd) }) : undefined} /> : null}
        {s?.quietHoursEnabled ? <MenuRow icon="bell" label="Quiet hours end" value={s.quietEnd}
          onPress={!busy ? () => save({ quietEnd: steppedQuietTime(s.quietEnd, s.quietStart) }) : undefined} /> : null}
      </MenuGroup>
      {pushOffered ? <MenuGroup title="Lock screen" footer={s ? PRIVACY_HINT[s.pushPrivacy] : undefined}>
        <MenuRow icon="bell" label="Lock-screen detail" value={s ? PRIVACY_LABEL[s.pushPrivacy] : "…"}
          onPress={s && !busy ? () => save({ pushPrivacy: nextPrivacy(s.pushPrivacy) }) : undefined} />
      </MenuGroup> : null}
    </>
  );
}

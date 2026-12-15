import { View } from "react-native";

import { Avatar } from "@/features/profile/Avatar";
import { contactAvatarFor } from "@/features/profile/ContactAvatar";
import { DEFAULT_AVATAR } from "@/features/profile/model";

import type { SenderSlot } from "./service";

/**
 * The shared photo, or the sender's assigned people sticker. A photo is shown only when the sender chose to share it on this payment; nothing else changed. Hidden from screen readers (as every
 * Avatar is): the name beside it identifies the sender.
 */
export function SenderAvatar({ slot, fallbackName, size }: { slot: SenderSlot; fallbackName: string; size: number }) {
  return (
    // Hides the image and the initials text on iOS and Android.
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Avatar
        name={slot.name ?? fallbackName}
        size={size}
        avatar={slot.photoUri ? { ...DEFAULT_AVATAR, kind: "photo" } : contactAvatarFor(slot.name ?? fallbackName)}
        photoUrl={slot.photoUri}
      />
    </View>
  );
}

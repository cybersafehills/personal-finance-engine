import { useState } from "react";

import { Text } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import {
  addFavorite,
  MAX_FAVORITES,
  moveFavorite,
  removeFavorite,
  saveFavorites,
  useFavorites,
  type FavoriteId,
} from "@/features/app-experience/favorites";
import { useSession } from "@/features/auth/SessionProvider";
import { actionAvailableHere, LAUNCHER_ACTIONS } from "@/features/pay/launcher";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useMessages } from "@/i18n/messages";

// Choose, order and remove the favourite services on Express's Pay home.
// Reordering uses Move up / Move down buttons, so it never needs a drag
// gesture. Kept on this phone. A favourite is only a pointer to a Pay service:
// tapping it opens the same screen the Pay sheet does.
export default function ExpressFavorites() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const list = useFavorites();
  const { payConfig, utilities } = useNavigationChrome();
  const [error, setError] = useState<string | null>(null);
  const m = useMessages().pay;

  async function update(next: FavoriteId[]) {
    if (!userId) return;
    setError(null);
    if (!(await saveFavorites(userId, next))) setError(m.favorites.saveFailed);
  }

  const label = (id: FavoriteId) => LAUNCHER_ACTIONS.find((a) => a.id === id)?.label ?? id;
  // Paying a person has its own row on the start screen, so it is never one of the tiles.
  const available = LAUNCHER_ACTIONS.filter((a) => a.id !== "pay_person" && !list.includes(a.id) && (!payConfig || actionAvailableHere(a, payConfig, utilities)));
  const full = list.length >= MAX_FAVORITES;

  return (
    <MenuScreen title={m.favorites.title} subtitle={m.favorites.subtitle(MAX_FAVORITES)}>
      {error ? (
        <Text color="attention" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <MenuGroup title={m.favorites.yours} footer={list.length ? m.favorites.yoursFooter : m.favorites.noneFooter}>
        {list.flatMap((id, i) => [
          <MenuRow key={`${id}-label`} icon="star" label={`${i + 1}. ${label(id)}`} />,
          ...(i > 0 ? [<MenuRow key={`${id}-up`} icon="arrow-up" label={m.favorites.moveUp} a11yLabel={m.favorites.moveUpName(label(id))} onPress={() => void update(moveFavorite(list, id, -1))} />] : []),
          ...(i < list.length - 1
            ? [<MenuRow key={`${id}-down`} icon="arrow-down" label={m.favorites.moveDown} a11yLabel={m.favorites.moveDownName(label(id))} onPress={() => void update(moveFavorite(list, id, 1))} />]
            : []),
          <MenuRow key={`${id}-remove`} icon="x" label={m.common.remove} a11yLabel={m.favorites.removeFrom(label(id))} onPress={() => void update(removeFavorite(list, id))} />,
        ])}
      </MenuGroup>
      <MenuGroup title={m.favorites.addGroup} footer={full ? m.favorites.full(MAX_FAVORITES) : undefined}>
        {available.map((a) => (
          <MenuRow
            key={a.id}
            icon="plus"
            label={a.label}
            a11yLabel={m.favorites.addTo(a.label)}
            onPress={full ? undefined : () => void update(addFavorite(list, a.id))}
          />
        ))}
      </MenuGroup>
      {list.length ? (
        <MenuGroup>
          <MenuRow icon="rotate-ccw" label={m.favorites.clear} onPress={() => void update([])} />
        </MenuGroup>
      ) : null}
    </MenuScreen>
  );
}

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

// Choose, order and remove the favourite services on Express's Pay home.
// Reordering uses Move up / Move down buttons, so it never needs a drag
// gesture. Kept on this phone. A favourite is only a pointer to a Pay service:
// tapping it opens the same screen the Pay sheet does.
export default function ExpressFavorites() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const list = useFavorites();
  const { payConfig } = useNavigationChrome();
  const [error, setError] = useState<string | null>(null);

  async function update(next: FavoriteId[]) {
    if (!userId) return;
    setError(null);
    if (!(await saveFavorites(userId, next))) setError("Couldn't save your favourites. Try again.");
  }

  const label = (id: FavoriteId) => LAUNCHER_ACTIONS.find((a) => a.id === id)?.label ?? id;
  const available = LAUNCHER_ACTIONS.filter((a) => !list.includes(a.id) && (!payConfig || actionAvailableHere(a, payConfig)));
  const full = list.length >= MAX_FAVORITES;

  return (
    <MenuScreen title="Favourite services" subtitle={`Pin up to ${MAX_FAVORITES} services to the top of Pay.`}>
      {error ? (
        <Text color="attention" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <MenuGroup title="Your favourites" footer={list.length ? "First in this list is first on Pay." : "None yet. Add one below."}>
        {list.flatMap((id, i) => [
          <MenuRow key={`${id}-label`} icon="star" label={`${i + 1}. ${label(id)}`} />,
          ...(i > 0 ? [<MenuRow key={`${id}-up`} icon="arrow-up" label="Move up" a11yLabel={`Move ${label(id)} up`} onPress={() => void update(moveFavorite(list, id, -1))} />] : []),
          ...(i < list.length - 1
            ? [<MenuRow key={`${id}-down`} icon="arrow-down" label="Move down" a11yLabel={`Move ${label(id)} down`} onPress={() => void update(moveFavorite(list, id, 1))} />]
            : []),
          <MenuRow key={`${id}-remove`} icon="x" label="Remove" a11yLabel={`Remove ${label(id)} from favourites`} onPress={() => void update(removeFavorite(list, id))} />,
        ])}
      </MenuGroup>
      <MenuGroup title="Add a service" footer={full ? `You have ${MAX_FAVORITES} favourites. Remove one to add another.` : undefined}>
        {available.map((a) => (
          <MenuRow
            key={a.id}
            icon="plus"
            label={a.label}
            a11yLabel={`Add ${a.label} to favourites`}
            onPress={full ? undefined : () => void update(addFavorite(list, a.id))}
          />
        ))}
      </MenuGroup>
      {list.length ? (
        <MenuGroup>
          <MenuRow icon="rotate-ccw" label="Clear all favourites" onPress={() => void update([])} />
        </MenuGroup>
      ) : null}
    </MenuScreen>
  );
}

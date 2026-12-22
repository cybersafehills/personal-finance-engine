import * as Linking from "expo-linking";
import { useState } from "react";

import { Button, SegmentedControl, Text } from "@/components/ds";
import { SHORTCUTS_APP_URL } from "@/features/ios-shortcuts/shortcuts";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import type { Step } from "@/i18n/areas/quickActions";
import { messagesFor, useMessages } from "@/i18n/messages";

import type { QuickActionGuideKey } from "./guides";
import { SCENES, type Scene } from "./scenes";
import { StepPlayer } from "./StepPlayer";

const USE_ICONS = {
  shortcuts: ["shopping-bag", "send", "edit-3"],
  screens: ["repeat", "smartphone", "calendar"],
  controls: ["phone-call", "layers", "zap"],
} as const;

/** One of the three tutorials under Settings › Widgets & quick actions. */
export function QuickActionGuide({ guide }: { guide: QuickActionGuideKey }) {
  const words = useMessages().quickActions;
  const title = useMessages().account.settings.systemActions[guide].label;
  const walks = words[guide].walks as Record<string, { label: string; steps: Step[] }>;
  const scenes = SCENES[guide] as Record<string, Scene[]>;
  const keys = Object.keys(walks);
  const [walk, setWalk] = useState(keys[0]);
  const [failed, setFailed] = useState(false);
  async function openShortcuts() {
    setFailed(false);
    try { await Linking.openURL(SHORTCUTS_APP_URL); } catch { setFailed(true); }
  }
  return (
    <MenuScreen title={title} anchor={messagesFor("en").account.settings.systemActions[guide].label} subtitle={words[guide].intro}>
      <SegmentedControl label={words.player.choose} inverse value={walk} onChange={setWalk} options={keys.map((key) => ({ value: key, label: walks[key].label }))} />
      <StepPlayer key={walk} scenes={scenes[walk]} steps={walks[walk].steps} words={words} />
      <MenuGroup title={words.usesTitle}>
        {words[guide].uses.map((use, i) => <MenuRow key={use.title} icon={USE_ICONS[guide][i]} label={use.title} hint={use.detail} />)}
      </MenuGroup>
      {guide === "shortcuts" ? <Button label={words.openShortcuts} variant="secondary" fullWidth onPress={() => void openShortcuts()} /> : null}
      {failed ? <Text color="attention" accessibilityRole="alert">{words.openShortcutsFailed}</Text> : null}
      <Text variant="label" color="menuMuted">{words.safety}</Text>
    </MenuScreen>
  );
}

import { Redirect, Stack } from "expo-router";
import { useState } from "react";

import { Text } from "@/components/ds";
import { useBudgetWidget } from "@/features/budget-widget/useBudgetWidget";
import { BUDGET_SCENES } from "@/features/quick-action-guides/scenes";
import { StepPlayer } from "@/features/quick-action-guides/StepPlayer";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { messagesFor, useMessages } from "@/i18n/messages";

const PRIVACY_ICONS = ["lock", "eye-off", "log-out"] as const;

/** Turns the budget widget on for this person and Space, and shows how to add it. */
export default function LeftToSpend() {
  const { available, on, setOn } = useBudgetWidget();
  const { active } = useActiveSpace();
  const words = useMessages().quickActions;
  const t = words.budget;
  const [failed, setFailed] = useState(false);
  if (!available) return <><Stack.Screen options={{ title: "" }} /><Redirect href="/settings" /></>;
  async function toggle(next: boolean) {
    setFailed(false);
    try { await setOn(next); } catch { setFailed(true); }
  }
  return (
    <MenuScreen title={t.title} anchor={messagesFor("en").quickActions.budget.title} subtitle={t.intro}>
      <MenuGroup footer={active ? t.toggleFooter(active.name) : undefined}>
        <MenuRow icon="target" label={t.toggle} toggle={on === true} onToggle={(next) => void toggle(next)} toggleDisabled={on === null} />
      </MenuGroup>
      {failed ? <Text variant="label" color="attention" accessibilityRole="alert">{t.saveFailed}</Text> : null}
      <Text variant="heading" accessibilityRole="header">{t.addTitle}</Text>
      <StepPlayer scenes={BUDGET_SCENES} steps={t.steps} words={words} />
      <MenuGroup title={t.privacyTitle} footer={t.updates}>
        {t.privacy.map((item, i) => <MenuRow key={item.title} icon={PRIVACY_ICONS[i]} label={item.title} hint={item.detail} />)}
      </MenuGroup>
    </MenuScreen>
  );
}

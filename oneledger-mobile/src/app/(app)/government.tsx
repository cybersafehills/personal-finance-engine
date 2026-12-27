import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, SegmentedControl, Text, TextField } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { useAppContent, wordsIn, type ContentService } from "@/features/app-content/content";
import { refreshAppContent } from "@/features/app-content/refresh";
import { billCode, findServices, readBill, type BillNetwork } from "@/features/government/services";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { telHrefForCode } from "@/features/pay/saved-codes";
import { accountNetwork } from "@/features/pay/target";
import { opensInApp } from "@/features/pay/launcher";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatFullDate } from "@/lib/kigali-time";
import { formatRwf } from "@/lib/money";
import { space } from "@/theme/tokens";

// Government services: pay an Irembo bill, or find the service that gives you one. Nothing is
// paid here. A bill opens the dialer with Irembo's own code, where the phone shows what is being
// paid before the PIN; everything else opens the organisation's menu or website. The list, fees
// and codes are published from the platform console.
export default function Government() {
  const all = useMessages();
  const m = all.pay.government;
  const { payConfig } = useNavigationChrome();
  const { settings } = useAppContent();
  const finishAtHome = useFinishAtHome();
  const [bill, setBill] = useState("");
  const [picked, setPicked] = useState<BillNetwork | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => void refreshAppContent(), []);

  // The network of the account Pay would use; either can still be chosen.
  const { data: accounts } = useQuery(useCallback(() => loadPayableAccounts("pay_person"), []));
  const network: BillNetwork = picked ?? (accountNetwork(accounts?.[0]?.provider) === "airtel" ? "airtel" : "mtn");

  const starts = settings.bill_starts.join(` ${m.or} `);
  const reading = readBill(bill);
  const code = reading.kind === "ready" ? billCode(network, reading.bill) : null;
  const billNote = reading.kind === "application" ? m.applicationNumber(starts) : reading.kind === "wrong_start" ? m.wrongStart(starts) : undefined;

  async function payBill() {
    if (!code) return;
    setProblem(null);
    try {
      await Linking.openURL(telHrefForCode(code));
      finishAtHome(null);
    } catch {
      setProblem(m.dialFailed(code));
    }
  }
  async function openLink(href: string, failed: string) {
    setProblem(null);
    try {
      await Linking.openURL(href);
    } catch {
      setProblem(failed);
    }
  }

  const groups = findServices(query);

  const details = (service: ContentService) => (
    <View key={`${service.id}-details`} style={{ padding: space[3], gap: space[3] }}>
      <Text variant="label" color="textSecondary">{wordsIn(service.hint)}</Text>
      <Text variant="caption" color="textMuted">{[m.providedBy(service.by), service.checked_on ? m.checkedOn(formatFullDate(service.checked_on)) : null].filter(Boolean).join(" · ")}</Text>
      {service.menu ? <Button label={m.dialMenu(service.menu)} variant="secondary" fullWidth onPress={() => void openLink(telHrefForCode(service.menu!), m.dialFailed(service.menu!))} /> : null}
      <Button label={m.openSite} variant="secondary" fullWidth onPress={() => void openLink(service.url, m.siteFailed(service.url))} />
    </View>
  );

  return (
    <Screen>
      <ScreenHeader title={m.title} subtitle={m.subtitle} />
      <Text variant="label" color="textSecondary">{m.independent}</Text>

      <Card style={{ gap: space[3] }}>
        <Text variant="heading" accessibilityRole="header">{m.billTitle}</Text>
        <TextField
          label={m.billLabel}
          value={bill}
          onChangeText={(text) => { setBill(text); setProblem(null); }}
          placeholder={`${settings.bill_starts[0]}…`}
          keyboardType="number-pad"
          maxLength={24}
          error={billNote}
          help={m.billHelp(starts)}
        />
        <SegmentedControl label={m.payWith} value={network} onChange={setPicked} options={[{ value: "mtn", label: "MTN MoMo" }, { value: "airtel", label: "Airtel Money" }]} />
        {code ? <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">{m.willDial(code)}</Text> : null}
        <Button label={m.payBill} fullWidth disabled={!code} onPress={() => void payBill()} />
        <Text variant="caption" color="textMuted">{m.billCheck}</Text>
      </Card>

      {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}

      <TextField label={m.search} value={query} onChangeText={setQuery} placeholder={m.searchPlaceholder} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />

      {groups.map(({ id, title, list }) => (
        <ListGroup key={id} title={title}>
          {list.flatMap((service) => {
            const expanded = open === service.id;
            const fee = service.fee ? formatRwf(service.fee) : m.feeVaries;
            const row = <ListRow key={service.id} label={wordsIn(service.name)} hint={fee} a11yLabel={`${wordsIn(service.name)}, ${fee}`} expanded={expanded} onPress={() => setOpen(expanded ? null : service.id)} />;
            return expanded ? [row, details(service)] : [row];
          })}
        </ListGroup>
      ))}
      {!groups.length ? <EmptyState title={m.noMatch} description={m.noMatchHint} /> : null}

      <Text variant="caption" color="textMuted">{m.checked}</Text>
      {payConfig && opensInApp(payConfig) ? <Button label={m.moreCodes} variant="ghost" onPress={() => router.push({ pathname: "/ussd", params: { category: "government", title: m.title } })} /> : null}
    </Screen>
  );
}

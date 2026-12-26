import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, ListGroup, ListRow, Screen, ScreenHeader, SegmentedControl, Text, TextField } from "@/components/ds";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { billCode, findServices, GOVERNMENT_GROUPS, readBill, type BillNetwork, type GovernmentService, type GovernmentServiceId } from "@/features/government/services";
import { loadPayableAccounts } from "@/features/pay/payment-accounts";
import { useFinishAtHome } from "@/features/pay/payment-update";
import { telHrefForCode } from "@/features/pay/saved-codes";
import { accountNetwork } from "@/features/pay/target";
import { opensInApp } from "@/features/pay/launcher";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatRwf } from "@/lib/money";
import { space } from "@/theme/tokens";

// Government services: pay an Irembo bill, or find the service that gives you one. Nothing is
// paid here. A bill opens the dialer with Irembo's own code, where the phone shows what is being
// paid before the PIN; everything else opens the organisation's menu or website.
export default function Government() {
  const all = useMessages();
  const m = all.pay.government;
  const { payConfig } = useNavigationChrome();
  const finishAtHome = useFinishAtHome();
  const [bill, setBill] = useState("");
  const [picked, setPicked] = useState<BillNetwork | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<GovernmentServiceId | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // The network of the account Pay would use; either can still be chosen.
  const { data: accounts } = useQuery(useCallback(() => loadPayableAccounts("pay_person"), []));
  const network: BillNetwork = picked ?? (accountNetwork(accounts?.[0]?.provider) === "airtel" ? "airtel" : "mtn");

  const reading = readBill(bill);
  const code = reading.kind === "ready" ? billCode(network, reading.bill) : null;
  const billNote = reading.kind === "application" ? m.applicationNumber : reading.kind === "wrong_start" ? m.wrongStart : undefined;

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

  const found = findServices(query, (s) => `${m.services[s.id].name} ${m.services[s.id].hint} ${m.groups[s.group]}`);
  const groups = GOVERNMENT_GROUPS.map((group) => ({ group, list: found.filter((s) => s.group === group) })).filter((g) => g.list.length);

  const details = (service: GovernmentService) => (
    <View key={`${service.id}-details`} style={{ padding: space[3], gap: space[3] }}>
      <Text variant="label" color="textSecondary">{m.services[service.id].hint}</Text>
      <Text variant="caption" color="textMuted">{m.providedBy(service.by)}</Text>
      {service.menu ? <Button label={m.dialMenu(service.menu)} variant="secondary" fullWidth onPress={() => void openLink(telHrefForCode(service.menu!), m.dialFailed(service.menu!))} /> : null}
      <Button label={m.openSite} variant="secondary" fullWidth onPress={() => void openLink(service.url, m.siteFailed(service.url))} />
    </View>
  );

  return (
    <Screen>
      <ScreenHeader title={m.title} subtitle={m.subtitle} />

      <Card style={{ gap: space[3] }}>
        <Text variant="heading" accessibilityRole="header">{m.billTitle}</Text>
        <TextField
          label={m.billLabel}
          value={bill}
          onChangeText={(text) => { setBill(text); setProblem(null); }}
          placeholder="88…"
          keyboardType="number-pad"
          maxLength={24}
          error={billNote}
          help={m.billHelp}
        />
        <SegmentedControl label={m.payWith} value={network} onChange={setPicked} options={[{ value: "mtn", label: "MTN MoMo" }, { value: "airtel", label: "Airtel Money" }]} />
        {code ? <Text variant="label" color="textSecondary" accessibilityLiveRegion="polite">{m.willDial(code)}</Text> : null}
        <Button label={m.payBill} fullWidth disabled={!code} onPress={() => void payBill()} />
        <Text variant="caption" color="textMuted">{m.billCheck}</Text>
      </Card>

      {problem ? <Text variant="label" color="attention" accessibilityRole="alert">{problem}</Text> : null}

      <TextField label={m.search} value={query} onChangeText={setQuery} placeholder={m.searchPlaceholder} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />

      {groups.map(({ group, list }) => (
        <ListGroup key={group} title={m.groups[group]}>
          {list.flatMap((service) => {
            const expanded = open === service.id;
            const fee = service.fee ? formatRwf(service.fee) : m.feeVaries;
            const row = <ListRow key={service.id} label={m.services[service.id].name} hint={fee} a11yLabel={`${m.services[service.id].name}, ${fee}`} expanded={expanded} onPress={() => setOpen(expanded ? null : service.id)} />;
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

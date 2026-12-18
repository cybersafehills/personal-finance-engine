import { router, Stack } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Badge, Button, Card, EmptyState, Screen, SegmentedControl, SelectField, Text, TextField } from "@/components/ds";
import { loadAccounts, type FinancialAccount } from "@/features/accounts/queries";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { addWallet, makeDefaultWallet, manageWallet } from "@/features/wallets/actions";
import { BankPicker } from "@/features/wallets/BankPicker";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

// What create_supported_wallet accepts.
const PROVIDERS = ["mtn_momo", "airtel_money", "bank", "cash", "other"] as const;
const CURRENCIES = ["RWF", "USD", "EUR"] as const;

type Outcome = { ok: boolean; message?: string };

export default function Accounts() {
  const { activeId } = useActiveSpace();
  // Keyed by Space, so nothing typed or listed carries over to another one.
  return <AccountsInSpace key={activeId ?? "none"} />;
}

function AccountsInSpace() {
  const { colors } = useTheme();
  const { active, activeId } = useActiveSpace();
  const load = useCallback(async () => {
    if (!activeId) throw new Error("no space");
    return loadAccounts(activeId);
  }, [activeId]);
  const { data, error, refresh } = useQuery(load);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const working = useRef(false);

  // The database enforces these too; this only hides what would be refused.
  const owner = active?.role === "owner";
  const canAdd = owner && active?.kind !== "household";

  /** One change at a time. Resolves true when it was saved. */
  async function change(run: () => Promise<Outcome>): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await run();
      if (!result.ok) { setMessage(result.message ?? "Couldn't save that. Please try again."); return false; }
      refresh();
      return true;
    } catch {
      setMessage("Couldn't save that. Check your connection and try again.");
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const confirmArchive = (account: FinancialAccount) =>
    Alert.alert(
      `Archive ${account.name}?`,
      "Its history is kept, and you can restore it later. New messages from a phone connected to it will be refused.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Archive", style: "destructive", onPress: () => void change(() => manageWallet(account.id, { action: "archive" })) },
      ],
    );

  const current = data?.filter((a) => !a.archived) ?? [];
  const archived = data?.filter((a) => a.archived) ?? [];

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: "Financial accounts", headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">Financial accounts</Text>
        <Text color="textMuted">The accounts your transactions belong to. OneLedger tracks them; it doesn&apos;t hold your money.</Text>
      </View>
      {message ? <Text color="attention" accessibilityRole="alert">{message}</Text> : null}
      {data && error ? <Text variant="label" color="attention">Couldn&apos;t refresh. Showing the last list.</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label="Try again" onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel="Loading your accounts" color={colors.accent} />
      ) : (
        <>
          {current.length === 0 ? <EmptyState title="No accounts yet" description="Add the first account you use." /> : null}
          {current.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              open={openId === account.id}
              onToggle={() => { setMessage(null); setOpenId(openId === account.id ? null : account.id); }}
              owner={owner}
              busy={busy}
              onRename={(name) => change(() => manageWallet(account.id, { action: "rename", name }))}
              onMain={() => void change(() => makeDefaultWallet(account.id))}
              onArchive={() => confirmArchive(account)}
            />
          ))}
          {canAdd ? <AddAccount busy={busy} onAdd={async (input) => {
            // A new wallet has no balance yet: ask for it straight away, so it never sits at "—".
            let id: string | null = null;
            const saved = await change(async () => { const r = await addWallet(input); if (r.ok && "id" in r && r.id) id = r.id; return r; });
            if (saved && id) router.push({ pathname: "/set-balance", params: { accountId: id } });
            return saved;
          }} /> : (
            <Text variant="label" color="textMuted">Only the owner of a Personal or organization Space can add an account here.</Text>
          )}
          {archived.length ? (
            <View style={styles.gap}>
              <Text variant="label" color="textMuted" accessibilityRole="header">Archived</Text>
              {archived.map((account) => (
                <Card key={account.id} style={styles.gapSmall}>
                  <View style={styles.titleRow}>
                    <WalletLogo provider={account.provider} name={account.name} size={44} />
                    <Text variant="bodyStrong" style={styles.name}>{account.name}</Text>
                  </View>
                  <Text variant="caption" color="textMuted">{describe(account)}</Text>
                  {owner ? <Button label="Restore" accessibilityLabel={`Restore ${account.name}`} variant="secondary" disabled={busy} onPress={() => void change(() => manageWallet(account.id, { action: "restore" }))} /> : null}
                </Card>
              ))}
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const describe = (a: FinancialAccount) => `${PROVIDER_LABEL[a.provider] ?? "Account"} · ${a.currency}`;

function AccountCard({ account, open, onToggle, owner, busy, onRename, onMain, onArchive }: {
  account: FinancialAccount; open: boolean; onToggle(): void; owner: boolean; busy: boolean;
  onRename(name: string): Promise<boolean>; onMain(): void; onArchive(): void;
}) {
  const [name, setName] = useState<string | null>(null);
  return (
    <Card style={styles.gapSmall}>
      <View style={styles.titleRow}>
        <WalletLogo provider={account.provider} name={account.name} size={44} />
        <Text variant="bodyStrong" style={styles.name}>{account.name}</Text>
        {account.isMain ? <Badge variant="accent">Main</Badge> : null}
      </View>
      <Text variant="caption" color="textMuted">{describe(account)}</Text>
      <View style={styles.row}>
        <Button label="View" accessibilityLabel={`View ${account.name}`} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/wallet/[id]", params: { id: account.id } })} />
        {owner ? <Button label={open ? "Close" : "Manage"} accessibilityLabel={`${open ? "Close" : "Manage"} ${account.name}`} accessibilityState={{ expanded: open }} variant="ghost" size="sm" onPress={() => { setName(null); onToggle(); }} /> : null}
      </View>
      {open && owner ? (
        name === null ? (
          <View style={styles.gapSmall}>
            <Button label="Rename" variant="secondary" fullWidth disabled={busy} onPress={() => setName(account.name)} />
            {account.isMain ? null : <Button label="Set as main account" variant="secondary" fullWidth disabled={busy} onPress={onMain} />}
            <Button label="Archive" variant="destructive" fullWidth disabled={busy} onPress={onArchive} />
          </View>
        ) : (
          <View style={styles.gapSmall}>
            <TextField label="Account name" value={name} onChangeText={setName} maxLength={120} autoFocus />
            <Button label="Save name" fullWidth loading={busy} disabled={!name.trim()} onPress={() => void onRename(name).then((saved) => { if (saved) setName(null); })} />
            <Button label="Cancel" variant="ghost" fullWidth onPress={() => setName(null)} />
          </View>
        )
      ) : null}
    </Card>
  );
}

function AddAccount({ busy, onAdd }: { busy: boolean; onAdd(input: { name: string; provider: string; currency: string }): Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<string>("mtn_momo");
  const [currency, setCurrency] = useState<string>("RWF");
  if (!open) return <Button label="Add account" fullWidth onPress={() => setOpen(true)} />;
  return (
    <Card style={styles.gap}>
      <Text variant="title" accessibilityRole="header">New account</Text>
      <SelectField label="Type" value={provider} searchable={false} onChange={(p) => p && setProvider(p as typeof provider)} options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_LABEL[p] }))} />
      {provider === "bank" ? <BankPicker name={name} onPick={setName} /> : null}
      <TextField label="Account name" value={name} onChangeText={setName} maxLength={120} placeholder="For example, My MoMo" />
      <Text variant="label" color="textSecondary">Currency</Text>
      <SegmentedControl label="Currency" value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
      <Button
        label="Create account"
        fullWidth
        loading={busy}
        disabled={!name.trim()}
        onPress={() => void onAdd({ name, provider, currency }).then((saved) => { if (saved) { setName(""); setOpen(false); } })}
      />
      <Button label="Cancel" variant="ghost" fullWidth disabled={busy} onPress={() => setOpen(false)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, gap: space[4] },
  gap: { gap: space[3] },
  gapSmall: { gap: space[2] },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  name: { flex: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});

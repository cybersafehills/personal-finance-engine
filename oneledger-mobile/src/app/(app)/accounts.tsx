import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Badge, Button, Card, EmptyState, Screen, SegmentedControl, SelectField, Text, TextField } from "@/components/ds";
import { loadAccounts, type FinancialAccount } from "@/features/accounts/queries";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { ActionProblem, type Problem } from "@/features/plan/ActionProblem";
import { addWallet, makeDefaultWallet, manageWallet } from "@/features/wallets/actions";
import { BalancePopup, type NewWallet } from "@/features/wallets/BalancePopup";
import { cleanBankNumber, shortBankNumber } from "@/features/wallets/bank-number-format";
import { loadBankNumbers, saveBankNumber } from "@/features/wallets/bank-numbers";
import { BankPicker } from "@/features/wallets/BankPicker";
import { PROVIDER_LABEL } from "@/features/wallets/display";
import { useQuery } from "@/hooks/useQuery";
import { getMessages, useMessages } from "@/i18n/messages";
import { space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

// What create_supported_wallet accepts.
const PROVIDERS = ["mtn_momo", "airtel_money", "bank", "cash", "other"] as const;
const CURRENCIES = ["RWF", "USD", "EUR"] as const;

type Outcome = { ok: boolean; message?: string; planLimit?: boolean };
/** What was pressed: an account's own card, or the add form. */
type Spot = string | "add";
type NewAccount = { name: string; provider: string; currency: NewWallet["currency"]; number?: string };

export default function Accounts() {
  const { activeId } = useActiveSpace();
  // Keyed by Space, so nothing typed or listed carries over to another one.
  return <AccountsInSpace key={activeId ?? "none"} />;
}

function AccountsInSpace() {
  const { colors } = useTheme();
  const t = useMessages().spaces.accounts;
  const { active, activeId } = useActiveSpace();
  // Opened by "Add wallet": the form comes first, and closing it goes back.
  const adding = useLocalSearchParams<{ add?: string }>().add === "1";
  const load = useCallback(async () => {
    if (!activeId) throw new Error(getMessages().spaces.accounts.noSpace);
    const [accounts, numbers] = await Promise.all([loadAccounts(activeId), loadBankNumbers(activeId)]);
    return { accounts, numbers };
  }, [activeId]);
  const { data, error, refresh } = useQuery(load);
  // Shown beside what was pressed: the top of a long page is out of sight.
  const [problem, setProblem] = useState<(Problem & { at: Spot }) | null>(null);
  const [created, setCreated] = useState<NewWallet | null>(null);
  const problemAt = (at: Spot) => (problem?.at === at ? problem : null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const working = useRef(false);

  // The database enforces these too; this only hides what would be refused.
  const owner = active?.role === "owner";
  const canAdd = owner && active?.kind !== "household";

  /** One change at a time. Resolves true when it was saved. */
  async function change(at: Spot, run: () => Promise<Outcome>): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = await run();
      if (!result.ok) { setProblem({ at, message: result.message ?? t.saveFailed, plan: result.planLimit }); return false; }
      refresh();
      return true;
    } catch {
      setProblem({ at, message: t.saveFailedConnection });
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const confirmArchive = (account: FinancialAccount) =>
    Alert.alert(
      t.archiveQuestion(account.name),
      t.archiveBody,
      [
        { text: t.keep, style: "cancel" },
        { text: t.archive, style: "destructive", onPress: () => void change(account.id, () => manageWallet(account.id, { action: "archive" })) },
      ],
    );

  const current = data?.accounts.filter((a) => !a.archived) ?? [];
  const archived = data?.accounts.filter((a) => a.archived) ?? [];

  const addForm = canAdd ? (
    <AddAccount
      startOpen={adding}
      busy={busy}
      problem={problemAt("add")}
      onClose={() => { setProblem(null); if (adding) router.back(); }}
      onAdd={async (input) => {
        // A new wallet has no balance yet: ask for it straight away, so it never sits at "—".
        let id: string | null = null;
        const saved = await change("add", async () => { const r = await addWallet(input); if (r.ok && "id" in r && r.id) id = r.id; return r; });
        if (saved && id) setCreated({ id, name: input.name.trim(), provider: input.provider, currency: input.currency });
        return saved;
      }}
    />
  ) : null;

  return (
    <Screen contentStyle={styles.content}>
      <Stack.Screen options={{ title: t.title, headerTitle: "", headerStyle: { backgroundColor: colors.background } }} />
      <View style={styles.gapSmall}>
        <Text variant="display" accessibilityRole="header">{t.title}</Text>
        <Text color="textMuted">{t.intro}</Text>
      </View>
      {data && error ? <Text variant="label" color="attention">{t.refreshFailed}</Text> : null}

      {!data ? (
        error
          ? <EmptyState title={error} action={<Button label={t.tryAgain} onPress={refresh} />} />
          : <ActivityIndicator accessibilityLabel={t.loading} color={colors.accent} />
      ) : (
        <>
          {adding ? addForm : null}
          {current.length === 0 ? <EmptyState title={t.noneTitle} description={t.noneBody} /> : null}
          {current.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              number={data.numbers[account.id] ?? null}
              problem={problemAt(account.id)}
              open={openId === account.id}
              onToggle={() => { setProblem(null); setOpenId(openId === account.id ? null : account.id); }}
              owner={owner}
              busy={busy}
              onRename={(name) => change(account.id, () => manageWallet(account.id, { action: "rename", name }))}
              onNumber={(text) => change(account.id, () => saveBankNumber(account.id, text))}
              onMain={() => void change(account.id, () => makeDefaultWallet(account.id))}
              onArchive={() => confirmArchive(account)}
            />
          ))}
          {canAdd ? (adding ? null : addForm) : <Text variant="label" color="textMuted">{t.ownerOnly}</Text>}
          {archived.length ? (
            <View style={styles.gap}>
              <Text variant="label" color="textMuted" accessibilityRole="header">{t.archived}</Text>
              {archived.map((account) => (
                <Card key={account.id} style={styles.gapSmall}>
                  <View style={styles.titleRow}>
                    <WalletLogo provider={account.provider} name={account.name} size={44} />
                    <Text variant="bodyStrong" style={styles.name}>{account.name}</Text>
                  </View>
                  <Text variant="caption" color="textMuted">{describe(account)}</Text>
                  <ActionProblem problem={problemAt(account.id)} />
                  {owner ? <Button label={t.restore} accessibilityLabel={t.restoreName(account.name)} variant="secondary" disabled={busy} onPress={() => void change(account.id, () => manageWallet(account.id, { action: "restore" }))} /> : null}
                </Card>
              ))}
            </View>
          ) : null}
        </>
      )}
      {created ? <BalancePopup wallet={created} onClose={() => { setCreated(null); refresh(); if (adding) router.back(); }} /> : null}
    </Screen>
  );
}

const describe = (a: FinancialAccount) => `${PROVIDER_LABEL[a.provider] ?? getMessages().spaces.accounts.account} · ${a.currency}`;

function AccountCard({ account, number, problem, open, onToggle, owner, busy, onRename, onNumber, onMain, onArchive }: {
  account: FinancialAccount; /** Their own bank account's number. */ number: string | null; problem: Problem | null;
  open: boolean; onToggle(): void; owner: boolean; busy: boolean;
  onRename(name: string): Promise<boolean>; onNumber(text: string): Promise<boolean>; onMain(): void; onArchive(): void;
}) {
  const [editing, setEditing] = useState<"name" | "number" | null>(null);
  const [text, setText] = useState("");
  const words = useMessages().spaces;
  const t = words.accounts, b = words.wallets.bank;
  const edit = (what: "name" | "number", start: string) => { setText(start); setEditing(what); };
  const saveEdit = () => void (editing === "number" ? onNumber(text) : onRename(text)).then((saved) => { if (saved) setEditing(null); });
  return (
    <Card style={styles.gapSmall}>
      <View style={styles.titleRow}>
        <WalletLogo provider={account.provider} name={account.name} size={44} />
        <Text variant="bodyStrong" style={styles.name}>{account.name}</Text>
        {account.isMain ? <Badge variant="accent">{t.main}</Badge> : null}
      </View>
      <Text variant="caption" color="textMuted">{describe(account)}{number ? ` · ${shortBankNumber(number)}` : ""}</Text>
      <View style={styles.row}>
        <Button label={t.view} accessibilityLabel={t.viewName(account.name)} variant="secondary" size="sm" onPress={() => router.push({ pathname: "/wallet/[id]", params: { id: account.id } })} />
        {owner ? <Button label={open ? t.close : t.manage} accessibilityLabel={t.toggleName(open, account.name)} accessibilityState={{ expanded: open }} variant="ghost" size="sm" onPress={() => { setEditing(null); onToggle(); }} /> : null}
      </View>
      {open && owner ? (
        editing === null ? (
          <View style={styles.gapSmall}>
            {account.provider === "bank" ? <Button label={number ? b.changeNumber : b.addNumber} variant="secondary" fullWidth disabled={busy} onPress={() => edit("number", number ?? "")} /> : null}
            <Button label={t.rename} variant="secondary" fullWidth disabled={busy} onPress={() => edit("name", account.name)} />
            {account.isMain ? null : <Button label={t.setMain} variant="secondary" fullWidth disabled={busy} onPress={onMain} />}
            <Button label={t.archive} variant="destructive" fullWidth disabled={busy} onPress={onArchive} />
          </View>
        ) : (
          <View style={styles.gapSmall}>
            {editing === "number"
              ? <NumberField label={b.numberField} value={text} onChange={setText} autoFocus />
              : <TextField label={t.accountName} value={text} onChangeText={setText} maxLength={120} autoFocus />}
            {/* An emptied number is removed, but only when there was one. */}
            <Button label={editing === "number" ? b.saveNumber : t.saveName} fullWidth loading={busy} disabled={!text.trim() && !(editing === "number" && number)} onPress={saveEdit} />
            <Button label={t.cancel} variant="ghost" fullWidth onPress={() => setEditing(null)} />
          </View>
        )
      ) : null}
      <ActionProblem problem={problem} />
    </Card>
  );
}

/** The bank's own number, typed as the bank writes it. */
function NumberField({ label, value, onChange, error, autoFocus = false }: { label: string; value: string; onChange(text: string): void; error?: string; autoFocus?: boolean }) {
  const b = useMessages().spaces.wallets.bank;
  return <TextField label={label} value={value} onChangeText={onChange} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={64} placeholder={b.numberPlaceholder} help={b.numberHelp} error={error} autoFocus={autoFocus} />;
}

function AddAccount({ startOpen, busy, problem, onAdd, onClose }: { startOpen: boolean; busy: boolean; problem: Problem | null; onAdd(input: NewAccount): Promise<boolean>; onClose(): void }) {
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<string>("mtn_momo");
  const [currency, setCurrency] = useState<NewWallet["currency"]>("RWF");
  const [number, setNumber] = useState("");
  const [numberError, setNumberError] = useState<string | null>(null);
  const words = useMessages().spaces;
  const t = words.accounts, b = words.wallets.bank;
  const bank = provider === "bank";

  async function create() {
    if (bank && number.trim() && !cleanBankNumber(number)) return setNumberError(b.numberInvalid);
    if (await onAdd({ name, provider, currency, ...(bank && number.trim() ? { number } : {}) })) {
      setName("");
      setNumber("");
      setOpen(false);
    }
  }

  if (!open) return startOpen ? null : <Button label={t.add} fullWidth onPress={() => setOpen(true)} />;
  return (
    <Card style={styles.gap}>
      <Text variant="title" accessibilityRole="header">{t.newAccount}</Text>
      <SelectField label={t.type} value={provider} searchable={false} onChange={(p) => p && setProvider(p as typeof provider)} options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_LABEL[p] }))} />
      {bank ? <BankPicker name={name} onPick={setName} /> : null}
      <TextField label={t.accountName} value={name} onChangeText={setName} maxLength={120} placeholder={t.namePlaceholder} />
      {bank ? <NumberField label={b.number} value={number} onChange={(text) => { setNumber(text); setNumberError(null); }} error={numberError ?? undefined} /> : null}
      <Text variant="label" color="textSecondary">{t.currency}</Text>
      <SegmentedControl label={t.currency} value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
      <ActionProblem problem={problem} />
      <Button label={t.create} variant={problem?.plan ? "secondary" : "primary"} fullWidth loading={busy} disabled={!name.trim()} onPress={() => void create()} />
      <Button label={t.cancel} variant="ghost" fullWidth disabled={busy} onPress={() => { setOpen(false); onClose(); }} />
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

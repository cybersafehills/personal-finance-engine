import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Button, Card, EmptyState, Screen, ScreenHeader, SegmentedControl, SelectField, SkeletonRows, Text, TextField } from "@/components/ds";
import {
  createManualTransaction,
  listManualAccounts,
  ManualEntryError,
} from "@/features/manual/actions";
import {
  buildManualTransaction,
  MANUAL_TYPES,
  type ManualTransactionType,
  type When,
} from "@/features/manual/input";
import { useQuery } from "@/hooks/useQuery";
import { listLocalAccounts, recordManualTransaction } from "@/offline/local-store";
import { useOffline } from "@/offline/offline-context";
import { readableDb } from "@/offline/runtime";
import { kigaliDateKey } from "@/lib/kigali-time";
import { space } from "@/theme/tokens";

// Record a transaction by hand: for money that moved outside MoMo, or when
// automatic recording missed something. It becomes an ordinary transaction
// (source "manual"); pick its category afterwards on its detail screen.
export default function AddTransaction() {
  // Accounts come from the device once its first download is done, so the form
  // works with no connection; otherwise from the server, as before.
  const loadAccounts = useCallback(async () => {
    const local = readableDb();
    if (local) {
      const accounts = await listLocalAccounts(local);
      if (accounts.length > 0) return accounts;
    }
    return listManualAccounts();
  }, []);
  const offline = useOffline();
  const { data: accounts, loading, error, refresh } = useQuery(loadAccounts);

  const params = useLocalSearchParams<{accountId?:string;entry?:string}>();
  const [accountId, setAccountId] = useState<string | null>(typeof params.accountId === "string" ? params.accountId : null);
  const [type, setType] = useState<ManualTransactionType>(params.entry === "income" ? "money_received" : "merchant_payment");
  const [direction, setDirection] = useState<"in" | "out">(params.entry === "income" ? "in" : "out");
  const [amountText, setAmountText] = useState("");
  const [feeText, setFeeText] = useState("");
  const [whenKind, setWhenKind] = useState<When["kind"]>("now");
  const [dateText, setDateText] = useState("");
  const [timeText, setTimeText] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);


  if (!accounts) {
    return (
      <Screen>
        {loading ? (
          <SkeletonRows count={4} label="Loading accounts" />
        ) : (
          <EmptyState
            title={error ?? "Couldn't load your accounts."}
            action={<Button label="Try again" variant="secondary" onPress={refresh} />}
          />
        )}
      </Screen>
    );
  }
  if (accounts.length === 0) {
    return (
      <Screen>
        <EmptyState
          variant="setup"
          title="Add an account first"
          description="A transaction has to belong to an account. Add one on the web, then come back."
        />
      </Screen>
    );
  }

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];

  // Only the kinds that fit the chosen direction are offered ("Other" fits both), so
  // the list is short and the two choices can never disagree.
  const typesFor = (dir: "in" | "out") => MANUAL_TYPES.filter((t) => t.direction === dir || t.key === "other");
  const typeOptions = typesFor(direction).map((t) => ({ value: t.key, label: t.label }));

  function chooseDirection(next: "in" | "out") {
    setDirection(next);
    if (!typesFor(next).some((t) => t.key === type)) setType(typesFor(next)[0].key);
  }

  async function save() {
    const when: When =
      whenKind === "custom"
        ? { kind: "custom", dateKey: dateText || kigaliDateKey(new Date().toISOString()), timeText }
        : { kind: whenKind };
    const built = buildManualTransaction(
      {
        transactionType: type,
        direction,
        amountText,
        feeText,
        when,
        counterpartyName: counterparty,
        notes,
      },
      account,
      Date.now(),
    );
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      // Only once the first download is done, so the saved entry is visible in the lists.
      const local = readableDb();
      if (local && offline.available) {
        // Saved on the device first, atomically with its upload entry. Never waits
        // on the network and never claims the server has it.
        const id = await recordManualTransaction(local, {
          args: built.args,
          account,
          transactionId: offline.newId(),
          opId: offline.newId(),
          nowIso: new Date().toISOString(),
        });
        offline.notifyLocalWrite();
        router.replace({ pathname: "/transaction/[id]", params: { id } });
        return;
      }
      const id = await createManualTransaction(built.args);
      router.replace({ pathname: "/transaction/[id]", params: { id } });
    } catch (e) {
      setFormError(e instanceof ManualEntryError ? e.message : "Couldn't save that. Try again.");
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader title="Add a transaction" subtitle="Record one by hand" />

      {/* The money: which way, how much, and any fee, together at the top. */}
      <Card style={{ gap: space[3] }}>
        <SegmentedControl
          label="Direction"
          value={direction}
          onChange={chooseDirection}
          options={[{ value: "out", label: "Money out" }, { value: "in", label: "Money in" }]}
        />
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <View style={{ flex: 2, minWidth: 0 }}>
            <TextField
              label={`Amount (${account.currency})`}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder="0"
            />
          </View>
          {direction === "out" ? (
            <View style={{ flex: 1, minWidth: 0 }}>
              <TextField label="Fee (optional)" value={feeText} onChangeText={setFeeText} keyboardType="decimal-pad" placeholder="0" />
            </View>
          ) : null}
        </View>
      </Card>

      {/* What it was and who with. */}
      <Card style={{ gap: space[3] }}>
        <SelectField
          label="What happened"
          value={type}
          onChange={(key) => key && setType(key as ManualTransactionType)}
          options={typeOptions}
          searchable={false}
        />
        <TextField
          label={direction === "in" ? "From whom (optional)" : "Who or what (optional)"}
          value={counterparty}
          onChangeText={setCounterparty}
          autoCapitalize="words"
        />
      </Card>

      {/* When, which account, and a note. */}
      <Card style={{ gap: space[3] }}>
        <View style={{ gap: space[1] }}>
          <Text variant="label" color="textSecondary">
            When
          </Text>
          <SegmentedControl
            label="When"
            value={whenKind}
            onChange={setWhenKind}
            options={[{ value: "now", label: "Just now" }, { value: "yesterday", label: "Yesterday" }, { value: "custom", label: "Pick a date" }]}
          />
        </View>
        {whenKind === "custom" ? (
          <View style={{ flexDirection: "row", gap: space[2] }}>
            <View style={{ flex: 3, minWidth: 0 }}>
              <TextField
                label="Date (YYYY-MM-DD)"
                value={dateText}
                onChangeText={setDateText}
                placeholder={kigaliDateKey(new Date().toISOString())}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={{ flex: 2, minWidth: 0 }}>
              <TextField
                label="Time (optional)"
                value={timeText}
                onChangeText={setTimeText}
                placeholder="14:30"
                autoCapitalize="none"
                autoCorrect={false}
                help="Kigali, 24-hour"
              />
            </View>
          </View>
        ) : null}
        {accounts.length > 1 ? (
          <SelectField
            label="Account"
            value={account.id}
            onChange={(id) => id && setAccountId(id)}
            options={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))}
          />
        ) : null}
        <TextField label="Note (optional)" value={notes} onChangeText={setNotes} multiline />
      </Card>

      {formError ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {formError}
        </Text>
      ) : null}
      <Button label="Add transaction" fullWidth loading={saving} onPress={save} />
    </Screen>
  );
}

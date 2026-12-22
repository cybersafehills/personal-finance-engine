import { lookup, useMessages } from "@/i18n/messages";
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
import { findSimilarEntries, type SimilarEntry } from "@/features/manual/similar";
import { SimilarNotice } from "@/features/manual/SimilarNotice";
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
  const msg = useMessages();
  const t = msg.activity.manual;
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
  // Entries that may already be this one, and the form they were found for.
  const [similar, setSimilar] = useState<{ form: string; entries: SimilarEntry[] } | null>(null);

  if (!accounts) {
    return (
      <Screen>
        {loading ? (
          <SkeletonRows count={4} label={t.loadingAccounts} />
        ) : (
          <EmptyState
            title={error ?? t.loadFailed}
            action={<Button label={msg.common.tryAgain} variant="secondary" onPress={refresh} />}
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
          title={t.addAccountFirst}
          description={t.addAccountDetail}
        />
      </Screen>
    );
  }

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];

  // Only the kinds that fit the chosen direction are offered ("Other" fits both), so
  // the list is short and the two choices can never disagree.
  const typesFor = (dir: "in" | "out") => MANUAL_TYPES.filter((kind) => kind.direction === dir || kind.key === "other");
  const typeOptions = typesFor(direction).map((kind) => ({ value: kind.key, label: lookup(t.types, kind.key) ?? kind.label }));

  function chooseDirection(next: "in" | "out") {
    setDirection(next);
    if (!typesFor(next).some((kind) => kind.key === type)) setType(typesFor(next)[0].key);
  }

  // Editing any of these makes an earlier warning out of date.
  const similarForm = [account.id, direction, amountText, whenKind, dateText, timeText].join("|");
  const warning = similar?.form === similarForm ? similar : null;

  async function save(checked = false) {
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
      if (!checked) {
        const entries = await findSimilarEntries(built.args, readableDb());
        if (entries.length > 0) {
          setSimilar({ form: similarForm, entries });
          setSaving(false);
          return;
        }
      }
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
      setFormError(e instanceof ManualEntryError ? e.message : t.saveFailed);
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScreenHeader title={t.title} subtitle={t.subtitle} guideId="page-add-a-transaction" />

      {/* The money: which way, how much, and any fee, together at the top. */}
      <Card style={{ gap: space[3] }}>
        <SegmentedControl
          label={t.direction}
          value={direction}
          onChange={chooseDirection}
          options={[{ value: "out", label: t.moneyOut }, { value: "in", label: t.moneyIn }]}
        />
        <View style={{ flexDirection: "row", gap: space[2] }}>
          <View style={{ flex: 2, minWidth: 0 }}>
            <TextField
              label={t.amount(account.currency)}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder="0"
            />
          </View>
          {direction === "out" ? (
            <View style={{ flex: 1, minWidth: 0 }}>
              <TextField label={t.fee} value={feeText} onChangeText={setFeeText} keyboardType="decimal-pad" placeholder="0" />
            </View>
          ) : null}
        </View>
      </Card>

      {/* What it was and who with. */}
      <Card style={{ gap: space[3] }}>
        <SelectField
          label={t.whatHappened}
          value={type}
          onChange={(key) => key && setType(key as ManualTransactionType)}
          options={typeOptions}
          searchable={false}
        />
        <TextField
          label={direction === "in" ? t.fromWhom : t.whoOrWhat}
          value={counterparty}
          onChangeText={setCounterparty}
          autoCapitalize="words"
        />
      </Card>

      {/* When, which account, and a note. */}
      <Card style={{ gap: space[3] }}>
        <View style={{ gap: space[1] }}>
          <Text variant="label" color="textSecondary">
            {t.when}
          </Text>
          <SegmentedControl
            label={t.when}
            value={whenKind}
            onChange={setWhenKind}
            options={[{ value: "now", label: t.justNow }, { value: "yesterday", label: t.yesterday }, { value: "custom", label: t.pickDate }]}
          />
        </View>
        {whenKind === "custom" ? (
          <View style={{ flexDirection: "row", gap: space[2] }}>
            <View style={{ flex: 3, minWidth: 0 }}>
              <TextField
                label={t.date}
                value={dateText}
                onChangeText={setDateText}
                placeholder={kigaliDateKey(new Date().toISOString())}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={{ flex: 2, minWidth: 0 }}>
              <TextField
                label={t.time}
                value={timeText}
                onChangeText={setTimeText}
                placeholder="14:30"
                autoCapitalize="none"
                autoCorrect={false}
                help={t.timeHelp}
              />
            </View>
          </View>
        ) : null}
        {accounts.length > 1 ? (
          <SelectField
            label={t.account}
            value={account.id}
            onChange={(id) => id && setAccountId(id)}
            options={accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.currency})` }))}
          />
        ) : null}
        <TextField label={t.note} value={notes} onChangeText={setNotes} multiline />
      </Card>

      {formError ? (
        <Text variant="label" color="attention" accessibilityRole="alert">
          {formError}
        </Text>
      ) : null}
      {warning ? (
        <SimilarNotice
          entries={warning.entries}
          saving={saving}
          onOpen={(id) => router.push({ pathname: "/transaction/[id]", params: { id } })}
          onSaveAnyway={() => void save(true)}
        />
      ) : (
        <Button label={t.submit} fullWidth loading={saving} onPress={() => void save()} />
      )}
    </Screen>
  );
}

import { fillUssdTemplate, type FillResult, type ParamKind } from "@/features/ussd/capability";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "@/features/pay/target";
import type { Messages } from "@/i18n/messages";

import {
  isUtilityService,
  normalizeUtilityId,
  payableNetworks,
  utilitySlots,
  type UtilityCode,
  type UtilityCodeUse,
  type UtilityService,
  type UtilitySlot,
} from "../../../../web/shared/utility-services";

// The saved ID numbers people pay utilities with, and the finished code for one
// of them. Pure. Which published code fits a slot is decided by the shared rules
// (web/shared/utility-services.ts), the same ones the server runs.

export type SavedId = {
  id: string;
  service: UtilityService;
  provider: string;
  name: string;
  number: string;
  /** "I always pay this amount", whole RWF. */
  usualAmount: number | null;
  /** The main meter (electricity only). */
  isMain: boolean;
};

export type SavedIdRow = {
  id: string;
  display_name: string;
  kind: string;
  account_reference: string | null;
  bill_service: string | null;
  bill_provider: string | null;
  usual_amount: number | null;
  is_default: boolean | null;
};

/** A saved payee as a utility ID, or null when it is something else (a person, a merchant). Meters are Cash Power's. */
export function toSavedId(row: SavedIdRow): SavedId | null {
  if (!row.account_reference) return null;
  const base = {
    id: row.id,
    name: row.display_name,
    number: row.account_reference,
    usualAmount: row.usual_amount,
    isMain: row.is_default === true,
  };
  if (row.kind === "meter") return { ...base, service: "buy_electricity", provider: "reg" };
  if (row.kind !== "biller" || !row.bill_provider || !isUtilityService(row.bill_service)) return null;
  return { ...base, service: row.bill_service, provider: row.bill_provider };
}

/** This slot's numbers, the main one first. */
export function idsFor(slot: Pick<UtilitySlot, "service" | "provider">, ids: readonly SavedId[]): SavedId[] {
  return ids
    .filter((i) => i.service === slot.service && i.provider === slot.provider)
    .sort((a, b) => Number(b.isMain) - Number(a.isMain));
}

/** The published codes and the saved numbers, both really read. */
export type UtilityState = {
  codes: UtilityCode[];
  ids: SavedId[];
  /** Company names by slug, for saved numbers of a company the app doesn't know by itself. */
  names: Record<string, string>;
};

/** Every slot there is, plus one for a saved number whose company has no code any more: it must not look lost. */
export function allSlots({ codes, ids, names }: UtilityState): UtilitySlot[] {
  const slots = utilitySlots(codes);
  for (const { service, provider } of ids) {
    if (slots.some((s) => s.service === service && s.provider === provider)) continue;
    slots.push({ service, provider, name: names[provider] ?? provider, idLabel: "account" });
  }
  return slots;
}

/** What is worth showing: payable today, or holding a number someone saved. */
export function offeredSlots(state: UtilityState): UtilitySlot[] {
  return allSlots(state).filter((slot) => payableNetworks(state.codes, slot).length > 0 || idsFor(slot, state.ids).length > 0);
}

/** Which ways in to show. Null = not known (loading, offline, failed), which never hides anything. */
export type UtilityOffer = { any: boolean; electricity: boolean } | null;

export function utilityOffer(state: UtilityState | null): UtilityOffer {
  if (!state) return null;
  const slots = offeredSlots(state);
  return { any: slots.length > 0, electricity: slots.some((s) => s.service === "buy_electricity") };
}

/** What was typed, as it will be dialled. A phone number is written the local way. */
export function readId(slot: UtilitySlot, input: string): string | null {
  if (slot.idLabel === "phone") {
    const msisdn = normalizeRwandaMsisdn(input);
    return msisdn ? formatLocalMsisdn(msisdn).replace(/\s/g, "") : null;
  }
  return normalizeUtilityId(slot.service, input);
}

/** The finished code: the ID in its place, and the amount when the code takes one. */
export function buildUtilityCode(code: UtilityCode, use: UtilityCodeUse, number: string, amount: number): FillResult {
  return fillUssdTemplate(
    code.ussd_template,
    { [use.idKey]: number, ...(use.amountKey ? { [use.amountKey]: String(amount) } : {}) },
    code.parameters.map((p) => ({
      key: p.key,
      kind: p.kind as ParamKind,
      required: p.required,
      formatRegex: p.format_regex,
      minLength: p.min_length,
      maxLength: p.max_length,
    })),
  );
}

/**
 * What to remember about the usual amount after paying: a number to keep, null to
 * forget it, undefined to leave it. Only the person's own tick changes it, so
 * paying a different amount once doesn't.
 */
export function usualAmountChange(ticked: boolean | null, amount: number, saved: number | null): number | null | undefined {
  if (ticked === true) return amount > 0 && amount !== saved ? amount : undefined;
  if (ticked === false) return saved === null ? undefined : null;
  return undefined;
}

export function slotTitle(slot: UtilitySlot, t: Messages["utility"]["services"]): string {
  return slot.service === "buy_electricity" ? t.payElectricity : t.pay(slot.name);
}

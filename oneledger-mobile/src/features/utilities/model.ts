import { fillUssdTemplate, type FillResult, type ParamKind } from "@/features/ussd/capability";
import { formatLocalMsisdn, normalizeRwandaMsisdn } from "@/features/pay/target";
import type { Messages } from "@/i18n/messages";

import {
  isUtilityService,
  normalizeUtilityId,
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

/** What was typed, as it will be dialled. A phone number is written the local way. */
export function readId(slot: UtilitySlot, input: string): string | null {
  if (slot.idLabel === "phone") {
    const msisdn = normalizeRwandaMsisdn(input);
    return msisdn ? formatLocalMsisdn(msisdn).replace(/\s/g, "") : null;
  }
  return normalizeUtilityId(slot.service, input);
}

export function readAmount(text: string): number {
  const digits = text.replace(/[,\s]/g, "");
  return /^\d{1,9}$/.test(digits) ? Number(digits) : 0;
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

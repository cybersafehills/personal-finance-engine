import { normalizeAccountReference } from "@/features/ussd/ekash";

const RULE_MIN_DIGITS = 4;

/** The number as it will be saved, or null when it can't be one. Same rule as the database. */
export function cleanBankNumber(text: string): string | null {
  const number = normalizeAccountReference(text);
  return number && number.length >= 4 && number.replace(/\D/g, "").length >= RULE_MIN_DIGITS ? number : null;
}

/** `•••• 2333`: enough to recognise the account by. */
export const shortBankNumber = (number: string): string => `•••• ${number.replace(/\D/g, "").slice(-4)}`;

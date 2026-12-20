// The bill labels the server writes (web/lib/bills/display.ts), in the chosen language.
import { getMessages, lookup, messagesFor } from "@/i18n/messages";
import { getLocale } from "@/i18n/store";
import { localizeAmount } from "@/lib/money";

import { knownText, serverMoney } from "./server-words";
import type { BillField } from "./types";

const server = () => getMessages().planning.bills.server;

export const statusText = (status: string, label: string): string => lookup(server().statuses, status) ?? label;
export const severityText = (severity: string, label: string): string => lookup(server().severities, severity) ?? label;
export const fieldLabel = (field: BillField): string => lookup(server().fields, field.key) ?? field.label;
export const fieldValue = (value: string): string => serverMoney(value);
export const typeText = (label: string): string => knownText((p) => p.bills.server.types, label);
export const actorText = (label: string): string => knownText((p) => p.bills.server.actors, label);

export function sizeText(label: string): string {
  if (getLocale() !== "fr") return label;
  const parts = /^([\d.]+) (B|KB|MB)$/.exec(label);
  return parts ? `${localizeAmount(parts[1])}\u00a0${({ B: "o", KB: "Ko", MB: "Mo" } as Record<string, string>)[parts[2]]}` : label;
}

export function eventText(label: string): string {
  const change = /^Status: (\w+) → (\w+)$/.exec(label);
  if (!change) return knownText((p) => p.bills.server.events, label);
  // The English screen keeps the server's line, raw state names and all.
  if (getMessages() === messagesFor("en")) return label;
  const name = (state: string) => lookup(server().statuses, state) ?? state;
  return server().statusChange(name(change[1]), name(change[2]));
}

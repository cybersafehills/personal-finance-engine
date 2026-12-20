import { Keyboard, Platform } from "react-native";

import { normalizeAccountReference } from "@/features/ussd/ekash";
import { normalizeRwandaMsisdn } from "./target";

// "Choose from my contacts": opens the phone's own contact picker, the user picks
// one person, and only that person's name and Rwandan mobile number come back.
// OneLedger reads and returns only the chosen contact. On Android the native
// contacts module requires READ_CONTACTS to retrieve that selection’s phone numbers.

export type PickedContact = { name: string; number: string };
export type PickResult = { ok: true; contact: PickedContact } | { ok: false; cancelled: boolean; message: string };

/** `+250 788 123 456` -> `+### ### ### ###`: the format of a number, never the number. */
export function numberShape(n: string): string {
  return n.replace(/\d/g, "#");
}

// Why a pick failed is logged (development only, and never the number or the name) so a
// phone that misbehaves can be diagnosed from the dev server's log.
function logWhy(why: string) {
  if (__DEV__) console.warn(`[contacts] ${why}`);
}

/** The first number that is a Rwandan mobile, shown the local way (078…). */
export function chooseRwandanNumber(numbers: readonly string[]): string | null {
  for (const n of numbers) {
    // Contacts are saved every way people write numbers: "+250 (0) 788…", "00250 788…", "0788…".
    const cleaned = n.replace(/\(0\)/g, "").trim().replace(/^00(?=250)/, "+");
    const normalized = normalizeRwandaMsisdn(cleaned);
    if (normalized) return `0${normalized.slice(3)}`;
  }
  return null;
}

/**
 * The first number usable as a bank account over eKash, by the same rules as the
 * eKash code: spaces and invisible formatting marks are dropped, and anything with
 * a "+", brackets, "*" or "#" is refused.
 */
export function chooseAccountNumber(numbers: readonly string[]): string | null {
  for (const n of numbers) {
    const ref = normalizeAccountReference(n.replace(/[\s\p{Cf}]/gu, ""));
    if (ref && /\d/.test(ref)) return ref;
  }
  return null;
}

type NativeContact = { getFullName(): Promise<string>; getPhones(): Promise<{ number?: string | null }[]> };
type LegacyContact = { name?: string; firstName?: string; lastName?: string; phoneNumbers?: { number?: string | null }[] };
type ContactsModule = { Contact: { presentPicker(): Promise<NativeContact | null> } };
type LegacyModule = {
  presentContactPickerAsync(): Promise<LegacyContact | null>;
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
};

async function allowAndroidContacts(contacts: Pick<LegacyModule, "requestPermissionsAsync">) {
  if (Platform.OS === "android" && !(await contacts.requestPermissionsAsync()).granted) {
    throw new Error("contacts_permission_denied");
  }
}

// Older installed binaries may contain ExpoContacts but not ExpoContactsNext.
// The explicit legacy entry point remains supported in SDK 58 and returns the
// chosen details directly, rather than needing another native-module generation.
async function loadCompatiblePicker(): Promise<ContactsModule> {
  // Load on tap so an unavailable native module never prevents the payment form opening.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const legacy: LegacyModule = require("expo-contacts/legacy");
  return { Contact: { presentPicker: async () => {
    await allowAndroidContacts(legacy);
    const c = await legacy.presentContactPickerAsync();
    return c ? {
      getFullName: async () => c.name ?? [c.firstName, c.lastName].filter(Boolean).join(" "),
      getPhones: async () => c.phoneNumbers ?? [],
    } : null;
  } } };
}

export async function savePhoneContact(name: string, number: string): Promise<{ ok: boolean; message: string }> {
  const normalized = chooseRwandanNumber([number]);
  if (!normalized) return { ok: false, message: "Enter a mobile number before adding a contact." };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const contacts: typeof import("expo-contacts/legacy") = require("expo-contacts/legacy");
    Keyboard.dismiss();
    await allowAndroidContacts(contacts);
    await contacts.presentFormAsync(undefined, {
      contactType: contacts.ContactTypes.Person,
      name: name.trim(), firstName: name.trim(),
      phoneNumbers: [{ label: "mobile", number: normalized }],
    }, { isNew: true });
    return { ok: true, message: "" };
  } catch (e) {
    if (e instanceof Error && e.message === "contacts_permission_denied") return { ok: false, message: "Allow Contacts access in your phone’s settings to add this person." };
    return { ok: false, message: "Couldn't open the new contact form. You can still save this person in OneLedger." };
  }
}

/** Opens the phone's new-contact form with a dial code as the number, so it can be called from Contacts too. */
export async function saveCodeAsPhoneContact(name: string, code: string): Promise<{ ok: boolean; message: string }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const contacts: typeof import("expo-contacts/legacy") = require("expo-contacts/legacy");
    Keyboard.dismiss();
    await allowAndroidContacts(contacts);
    await contacts.presentFormAsync(undefined, {
      contactType: contacts.ContactTypes.Person,
      name: name.trim(), firstName: name.trim(),
      phoneNumbers: [{ label: "other", number: code }],
    }, { isNew: true });
    return { ok: true, message: "" };
  } catch (e) {
    if (e instanceof Error && e.message === "contacts_permission_denied") return { ok: false, message: "Allow Contacts access in your phone’s settings to add this code." };
    return { ok: false, message: "Couldn't open the new contact form. The code is still saved in OneLedger." };
  }
}

export async function pickPhoneContact(load: () => Promise<ContactsModule> = loadCompatiblePicker, options: { /** eKash also pays bank accounts. */ accounts?: boolean } = {}): Promise<PickResult> {
  let picked: NativeContact | null;
  try {
    const { Contact } = await load();
    picked = await Contact.presentPicker();
  } catch (e) {
    logWhy(`the picker could not open: ${e instanceof Error ? e.message : String(e)}`);
    if (e instanceof Error && e.message === "contacts_permission_denied") return { ok: false, cancelled: false, message: "Allow Contacts access in your phone’s settings to choose a number, or type it here." };
    return { ok: false, cancelled: false, message: "Your phone's contacts couldn't be opened. Type the number instead." };
  }
  if (!picked) {
    logWhy("the picker was closed without a choice");
    return { ok: false, cancelled: true, message: "" };
  }
  let phones: { number?: string | null }[];
  let fullName = "";
  try {
    phones = await picked.getPhones();
  } catch (e) {
    logWhy(`the chosen contact's numbers could not be read: ${e instanceof Error ? e.message : String(e)}`);
    return { ok: false, cancelled: false, message: "We couldn't read that contact's number. Type it instead." };
  }
  try {
    fullName = (await picked.getFullName()) ?? "";
  } catch {
    // The name is a convenience: a contact without a readable one still gives its number.
  }
  const numbers = phones.map((p) => p.number ?? "");
  const number = chooseRwandanNumber(numbers) ?? (options.accounts ? chooseAccountNumber(numbers) : null);
  if (!number) {
    logWhy(`the chosen contact has ${phones.length} number(s), none a Rwandan mobile (shapes: ${phones.map((p) => numberShape(p.number ?? "")).join(" | ") || "none"})`);
    return { ok: false, cancelled: false, message: "That contact has no Rwandan mobile number." };
  }
  return { ok: true, contact: { name: fullName.trim(), number } };
}

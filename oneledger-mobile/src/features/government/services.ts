import { getAppContent, wordsIn, type ContentService } from "@/features/app-content/content";

// Paying an Irembo bill, and finding a government service. The services, fees, codes and the
// numbers a bill starts with come from App content in the platform console (features/app-content).

export type BillNetwork = "mtn" | "airtel";
export type BillReading = { kind: "empty" } | { kind: "ready"; bill: string } | { kind: "application" } | { kind: "wrong_start" } | { kind: "short" };

/**
 * A typed Irembo bill number. Bills start with 88 (87 for some police and vehicle ones); B2 and
 * C2 are application numbers, which can't be paid. Irembo doesn't publish the length, so only a
 * number too short or long to be one is stopped: the phone shows the bill before the PIN.
 */
export function readBill(input: string): BillReading {
  const text = input.replace(/[\s-]/g, "").toUpperCase();
  if (!text) return { kind: "empty" };
  if (/^[BC]/.test(text)) return { kind: "application" };
  const known = getAppContent().settings.bill_starts.some((start) => text.startsWith(start) || start.startsWith(text));
  if (!/^\d+$/.test(text) || !known) return { kind: "wrong_start" };
  return text.length >= 8 && text.length <= 20 ? { kind: "ready", bill: text } : { kind: "short" };
}

/** Irembo's own code for paying a bill, with the bill number in its place. */
export const billCode = (network: BillNetwork, bill: string): string => getAppContent().settings[`irembo_bill_${network}`].replace("{bill}", bill);

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The categories in order, each with the services that hold every word typed. Accents and case don't matter. */
export function findServices(query: string): { id: string; title: string; list: ContentService[] }[] {
  const { settings, services } = getAppContent();
  const asked = plain(query).split(/\s+/).filter(Boolean);
  return settings.groups.map((group) => {
    const title = wordsIn(group);
    const list = services.filter((s) => {
      if (s.group !== group.id) return false;
      const text = plain(`${wordsIn(s.name)} ${wordsIn(s.hint)} ${title} ${s.by}`);
      return asked.every((word) => text.includes(word));
    });
    return { id: group.id, title, list };
  }).filter((g) => g.list.length);
}

import { getMessages, messagesFor } from "@/i18n/messages";
import { explainError } from "@/offline/status";

// The offline layer writes its status and reasons in English. The sync screen says them in the
// chosen language by matching them exactly; anything else is shown as it came.

const counted = ["offlineSaved", "toSync"] as const;
const countedDetails = ["conflicts", "notSent"] as const;

/** The number in a sentence, when it is exactly the one `write` makes for that number. */
function countIn(text: string, write: (n: number) => string): number | null {
  const found = /\d+/.exec(text);
  return found && write(Number(found[0])) === text ? Number(found[0]) : null;
}

export function syncStatusText(text: string): string {
  const english = messagesFor("en").connect.sync;
  const words = getMessages().connect.sync;
  for (const group of ["labels", "details"] as const) {
    const table = english[group] as Record<string, unknown>;
    const key = Object.keys(table).find((k) => table[k] === text);
    if (key) return (words[group] as Record<string, unknown>)[key] as string;
  }
  for (const key of counted) {
    const n = countIn(text, english.labels[key]);
    if (n !== null) return words.labels[key](n);
  }
  for (const key of countedDetails) {
    const n = countIn(text, english.details[key]);
    if (n !== null) return words.details[key](n);
  }
  return text;
}

/** `explainError` in the chosen language. */
export function syncErrorText(code: string | null): string {
  const sentence = explainError(code);
  const english = messagesFor("en").connect.sync.errors;
  const key = (Object.keys(english) as (keyof typeof english)[]).find((k) => english[k] === sentence);
  return key ? getMessages().connect.sync.errors[key] : sentence;
}

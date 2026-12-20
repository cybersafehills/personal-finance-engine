import { getMessages, type Messages } from "@/i18n/messages";

type Words = Messages["spaces"];

/**
 * A fixed table of words (a label per id) whose values are read when used, so screens and
 * shared code that index it follow the chosen language. Ids not in `keys` read as undefined.
 */
export function liveTable<K extends string>(keys: readonly K[], read: (words: Words, key: K) => string): Record<K, string> {
  const table = {} as Record<K, string>;
  for (const key of keys) {
    Object.defineProperty(table, key, { enumerable: true, get: () => read(getMessages().spaces, key) });
  }
  return table;
}

/** An option whose label is read when drawn. */
export function liveOption<V extends string>(value: V, read: (words: Words) => string): { value: V; label: string } {
  return Object.defineProperty({ value } as { value: V; label: string }, "label", { enumerable: true, get: () => read(getMessages().spaces) });
}

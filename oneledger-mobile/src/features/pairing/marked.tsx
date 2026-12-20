import { Text } from "@/components/ds";

/** A sentence whose `**…**` words are drawn in bold, so each language keeps its own word order. */
export function marked(value: string) {
  return value.split(/(\*\*.*?\*\*)/g).map((part, i) =>
    part.startsWith("**") ? <Text key={i} variant="bodyStrong">{part.slice(2, -2)}</Text> : part,
  );
}

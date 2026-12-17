/** The first sentence of a longer description: the one line worth showing before you dial. */
export function firstSentence(text: string | null): string | null {
  if (!text) return null;
  const match = text.trim().match(/^.*?[.!?](\s|$)/);
  return (match ? match[0] : text).trim();
}

/**
 * A code template for people: placeholders become readable tokens, so
 * `*182*1*2*{receiver}*{amount}#` reads `*182*1*2*‹receiver›*‹amount›#`.
 * Display only: the dial string is still built from the raw template.
 */
export function friendlyTemplate(template: string): string {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (_m, key: string) => `‹${key.replace(/_/g, " ")}›`);
}

/** Text a screen reader should say for a template: "receiver" and "amount" instead of the braces. */
export function spokenTemplate(template: string): string {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (_m, key: string) => ` ${key.replace(/_/g, " ")} `).replace(/\s+/g, " ").trim();
}

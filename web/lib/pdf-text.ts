/**
 * Text the PDF's built-in fonts can draw. They have no minus sign (U+2212) and
 * drop it without a word, so a loss read as a gain. The plain hyphen is there.
 */
export function printable(text: string): string {
  return text.replaceAll("\u2212", "-");
}

import { encode } from "uqr";

// QR module grid for `text` (true = dark), no quiet zone. `uqr` is pure
// JavaScript (no native code), the same library the web app uses.
// `ecc` "H" survives about 30% of the code being covered, which a logo in the middle needs.
export function qrMatrix(text: string, ecc: "L" | "M" | "Q" | "H" = "L"): boolean[][] {
  return encode(text, { border: 0, ecc }).data;
}

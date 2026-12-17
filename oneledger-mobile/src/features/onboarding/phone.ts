// Turns what a person types into the international form the database accepts.
const DIAL: Record<string, string> = { RW: "250", KE: "254", UG: "256", TZ: "255", BI: "257", CD: "243", ZA: "27", GB: "44", US: "1", FR: "33" };

export const dialCode = (country: string): string => `+${DIAL[country] ?? DIAL.RW}`;

/** "+250788123456", or null when it cannot be a phone number. */
export function internationalPhone(input: string, country: string): string | null {
  const typed = input.replace(/[\s().-]/g, "");
  const code = dialCode(country);
  const digits = typed.startsWith("+") ? typed
    : typed.startsWith("00") ? `+${typed.slice(2)}`
    // Typed with the country code but no plus.
    : typed.startsWith(code.slice(1)) && typed.length > 10 ? `+${typed}`
    : `${code}${typed.replace(/^0/, "")}`;
  return /^\+[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

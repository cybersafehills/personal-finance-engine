import { clearQueryCache } from "@/hooks/query-cache";
import { resetLocaleForTests } from "@/i18n";

// Module state must never leak from one test into the next.
afterEach(() => clearQueryCache());
// Tests read the English words unless they choose another language.
beforeEach(() => resetLocaleForTests("en"));

// Tests run without Liquid Glass, like an older iPhone; the glass tests switch it on.
jest.mock("expo-glass-effect", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return { GlassView: View, GlassContainer: View, isLiquidGlassAvailable: jest.fn(() => false), isGlassEffectAPIAvailable: jest.fn(() => false) };
});

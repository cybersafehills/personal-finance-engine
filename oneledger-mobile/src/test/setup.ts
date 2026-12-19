import { clearQueryCache } from "@/hooks/query-cache";
import { resetLocaleForTests } from "@/i18n";

// Module state must never leak from one test into the next.
afterEach(() => clearQueryCache());
// Tests read the English words unless they choose another language.
beforeEach(() => resetLocaleForTests("en"));

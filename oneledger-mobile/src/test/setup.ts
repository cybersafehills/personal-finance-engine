import { clearQueryCache } from "@/hooks/query-cache";

// Module state must never leak from one test into the next.
afterEach(() => clearQueryCache());

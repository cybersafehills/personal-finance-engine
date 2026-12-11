import "server-only";
import { consoleRpc, type Session } from "./access";
import type { Product } from "./pricing";
import type { Operations } from "./revenue";

export async function loadRevenue(session: Session) {
  const [ops, catalogue] = await Promise.all([
    consoleRpc<Operations>(session, "console_subscription_operations"),
    consoleRpc<Product[]>(session, "console_pricing_catalogue"),
  ]);
  return ops.ok && catalogue.ok ? { ok: true as const, ops: ops.data, products: catalogue.data } : { ok: false as const };
}

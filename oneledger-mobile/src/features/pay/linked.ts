import { supabase } from "@/api/supabase";

/** The recorded transaction a payment was matched to, or null while there is none. */
export async function getLinkedTransactionId(intentId: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("payment_intents").select("linked_transaction_id").eq("id", intentId).maybeSingle();
  if (error) return null;
  return (data as { linked_transaction_id: string | null } | null)?.linked_transaction_id ?? null;
}

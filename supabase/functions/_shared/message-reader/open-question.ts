import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { Question } from "./triage.ts";

/**
 * Puts the question on the person's Home, unless the database finds it would be
 * a false alarm. Never throws: a lost question must not lose the message.
 */
export async function openQuestion(
  // deno-lint-ignore no-explicit-any
  client: SupabaseClient<any, any, any>,
  momoMessageId: string,
  question: Question,
): Promise<void> {
  try {
    const { error } = await client.rpc("open_message_check", {
      p_momo_message_id: momoMessageId,
      p_reason: question.reason,
      p_amount: question.amount,
      p_direction: question.direction,
      p_counterparty: question.counterparty,
      p_occurred_at: question.occurredAt,
    });
    if (error) throw new Error(error.code ?? "rpc_failed");
  } catch (err) {
    console.error(JSON.stringify({
      event: "open_message_check_failed",
      message: err instanceof Error ? err.message.slice(0, 60) : "unknown",
    }));
  }
}

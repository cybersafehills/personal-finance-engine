-- Financial-integrity hardening (audit follow-up, handoff invariant 8:
-- "deduplication is source/tenant scoped").
--
-- 1. transaction_duplicate_candidates() is called by the service-role
--    ingestion paths (ingest-momo, process-raw-events). With no auth.uid()
--    it deliberately returned same-fingerprint rows from EVERY workspace, so
--    customer B's incoming SMS could be stamped `possible_duplicate` because
--    customer A had an identical-looking transaction (same masked id,
--    amount, counterparty and minute - trivially true when the source has no
--    masked identifier). That pollutes B's review queue and turns another
--    tenant's ledger into an oracle. The function now takes the workspace the
--    caller is ingesting into. A service-role call WITHOUT a workspace
--    matches nothing (fail closed: a missed advisory flag is harmless, a
--    cross-tenant read is not). Signed-in callers keep the old behaviour
--    (every row they may see through can_view_source_in_space), optionally
--    narrowed to one workspace. Existing 2-argument calls keep working: the
--    new parameter has a default.
--
-- Identical lines within one statement are handled by
-- 20270221000000_statement_import_accuracy. This file must not redefine
-- _import_statement_rows(): doing so would undo that migration.

drop function if exists public.transaction_duplicate_candidates(text, uuid);

create function public.transaction_duplicate_candidates(
  p_fingerprint text,
  p_exclude_id uuid default null,
  p_workspace_id uuid default null
)
returns setof uuid
language sql
security definer
set search_path = public
stable
as $$
  select t.id
  from public.transactions t
  where t.dedupe_fingerprint is not null
    and t.dedupe_fingerprint = p_fingerprint
    and t.dedupe_state <> 'merged'
    and (p_exclude_id is null or t.id <> p_exclude_id)
    and (p_workspace_id is null or t.workspace_id = p_workspace_id)
    and (
      case
        when auth.uid() is null then p_workspace_id is not null
        else public.can_view_source_in_space(t.financial_source_id, t.workspace_id)
      end
    );
$$;

comment on function public.transaction_duplicate_candidates(text, uuid, uuid) is
  'Same-fingerprint, non-merged transactions. Signed-in callers: those they can see (optionally within p_workspace_id). Service role: only within the given p_workspace_id; with no workspace it returns nothing.';

revoke all on function public.transaction_duplicate_candidates(text, uuid, uuid) from public;
grant execute on function public.transaction_duplicate_candidates(text, uuid, uuid) to authenticated, service_role;

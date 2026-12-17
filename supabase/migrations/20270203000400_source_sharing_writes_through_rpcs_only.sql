-- Source sharing is written through the RPCs only.
--
-- The rule: a share link is never wider than its source's visibility_mode.
-- set_source_visibility, allocate_source_to_space and
-- set_source_space_link_status keep it (latest definitions:
-- 20270202000000). The Phase Q grants (20260910000000) also let the
-- source's owner write both tables directly through PostgREST, which skips
-- the rule: e.g. setting a revoked link of a private account back to
-- 'active' showed the account to the household again. A direct write also
-- skipped the household-only check and the audit trail, and the link
-- UPDATE policy did not check membership of the workspace_id written.
--
-- No web, mobile or edge-function code writes either table with a user
-- session. The SQL writers are SECURITY DEFINER functions, which run as
-- their owner, and service_role keeps its grants, so neither is affected.
--
-- Grants rather than a constraint trigger: the writes themselves are what
-- an owner should not have.

-- source_space_links: authenticated is read-only. The insert/update
-- policies from Phase Q stay; without a grant they allow nothing.
revoke insert, update on public.source_space_links from authenticated;

-- financial_sources: every column stays owner-updatable except
-- visibility_mode (set_source_visibility). A column revoke does nothing
-- while the table-level grant stands, so replace it with a column list.
-- A column added later gets no UPDATE grant unless its migration adds one.
--
-- INSERT is unchanged: a new source has no links, so any visibility_mode
-- on it exposes nothing, and links can only come from the RPCs.
revoke update on public.financial_sources from authenticated;
grant update (
  id,
  owner_user_id,
  provider,
  source_type,
  display_name,
  currency,
  masked_identifier,
  status,
  created_by,
  created_at,
  updated_at,
  connector_installation_id,
  provider_key,
  external_source_ref_hash,
  ingest_email_token
) on public.financial_sources to authenticated;

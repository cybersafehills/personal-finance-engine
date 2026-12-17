-- Source sharing: narrowing must also cover paused links, and no status
-- change may bring a link back beyond the source's own setting.
--
-- The bug (20260914000000): set_source_visibility() only touched links
-- with status = 'active', so a PAUSED link survived "Make private" (or a
-- narrowing to share_transactions) unchanged.
-- set_source_space_link_status() never looked at the source's
-- visibility_mode, and can_view_source_in_space() grants household access
-- from an active link alone. Pause -> Make private -> Resume therefore
-- showed the account to the household again while it was labelled Private.
--
-- All three functions below are re-issued from 20260914000000, their only
-- earlier definition:
--   * set_source_visibility: narrowing covers paused links too.
--     (Downgrading share_account also covers revoked rows, since a revoked
--     link can be set back to active.)
--   * set_source_space_link_status: activating is refused for a
--     personal_only source, and clamped to share_transactions when that is
--     the source's setting. Pausing and revoking are always allowed.
--   * allocate_source_to_space: only change is FOR UPDATE on the source
--     row, so it cannot interleave with a concurrent "Make private".
-- The final block repairs rows already in a bad state. Safe to re-run.

-- set_source_visibility: the owner sets the maximum a source may ever
-- expose to any Space. -> personal_only revokes every active or paused
-- link; -> share_transactions downgrades every share_account link.
create or replace function public.set_source_visibility(
  p_source_id uuid,
  p_visibility_mode text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
  v_link record;
begin
  if p_visibility_mode not in ('personal_only', 'share_transactions', 'share_account') then
    raise exception 'Unknown visibility mode: %', p_visibility_mode;
  end if;

  if not public.owns_financial_source(p_source_id) then
    raise exception 'Only the owner of a financial source can change its sharing.';
  end if;

  select visibility_mode into v_old from public.financial_sources where id = p_source_id;

  update public.financial_sources
  set visibility_mode = p_visibility_mode
  where id = p_source_id;

  -- Cascade to existing links when narrowing.
  if p_visibility_mode = 'personal_only' then
    for v_link in
      select workspace_id from public.source_space_links
      where financial_source_id = p_source_id and status in ('active', 'paused')
    loop
      update public.source_space_links
      set status = 'revoked'
      where financial_source_id = p_source_id and workspace_id = v_link.workspace_id;

      perform public.record_space_audit_event(
        v_link.workspace_id, 'source.sharing_revoked', 'financial_source', p_source_id,
        jsonb_build_object('reason', 'owner set source to personal_only'), null);
      perform public.record_space_activity(
        v_link.workspace_id, 'source.unshared',
        'A shared account was made private', 'financial_source', p_source_id);
    end loop;

  elsif p_visibility_mode = 'share_transactions' then
    for v_link in
      select workspace_id from public.source_space_links
      where financial_source_id = p_source_id
        and visibility_mode = 'share_account'
    loop
      update public.source_space_links
      set visibility_mode = 'share_transactions'
      where financial_source_id = p_source_id and workspace_id = v_link.workspace_id;

      perform public.record_space_audit_event(
        v_link.workspace_id, 'source.visibility_narrowed', 'financial_source', p_source_id,
        jsonb_build_object('mode', 'share_account'),
        jsonb_build_object('mode', 'share_transactions'));
    end loop;
  end if;
end;
$$;

revoke all on function public.set_source_visibility(uuid, text) from public;
grant execute on function public.set_source_visibility(uuid, text) to authenticated;

-- allocate_source_to_space: the explicit "share" action, and the only one
-- that raises the source's setting.
create or replace function public.allocate_source_to_space(
  p_source_id uuid,
  p_workspace_id uuid,
  p_visibility_mode text,
  p_is_default boolean default false,
  p_effective_from timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_status text;
  v_ceiling text;
begin
  if p_visibility_mode not in ('share_transactions', 'share_account') then
    raise exception 'A share link must be share_transactions or share_account.';
  end if;

  if not public.owns_financial_source(p_source_id) then
    raise exception 'Only the owner of a financial source can share it.';
  end if;

  if not public.is_workspace_member(p_workspace_id, 'member') then
    raise exception 'You must be a member of that Space to share a source into it.';
  end if;

  select kind, status into v_kind, v_status from public.workspaces where id = p_workspace_id;
  if v_kind is null then
    raise exception 'Space not found.';
  end if;
  if v_kind <> 'household' then
    raise exception 'Per-source sharing applies only to household Spaces.';
  end if;
  if v_status <> 'active' then
    raise exception 'That Space is not active.';
  end if;

  -- Raise the source's own ceiling if this link needs more than it currently allows.
  select visibility_mode into v_ceiling from public.financial_sources
  where id = p_source_id for update;
  if v_ceiling = 'personal_only'
     or (v_ceiling = 'share_transactions' and p_visibility_mode = 'share_account') then
    update public.financial_sources set visibility_mode = p_visibility_mode where id = p_source_id;
  end if;

  if p_is_default then
    update public.source_space_links
    set is_default_target = false
    where financial_source_id = p_source_id and is_default_target;
  end if;

  insert into public.source_space_links
    (financial_source_id, workspace_id, visibility_mode, is_default_target,
     effective_from, status, created_by)
  values
    (p_source_id, p_workspace_id, p_visibility_mode, p_is_default,
     p_effective_from, 'active', auth.uid())
  on conflict (financial_source_id, workspace_id) do update
    set visibility_mode = excluded.visibility_mode,
        is_default_target = excluded.is_default_target,
        effective_from = excluded.effective_from,
        status = 'active',
        updated_at = now();

  perform public.record_space_audit_event(
    p_workspace_id, 'source.shared', 'financial_source', p_source_id, null,
    jsonb_build_object('visibility_mode', p_visibility_mode, 'is_default', p_is_default));
  perform public.record_space_activity(
    p_workspace_id, 'source.shared',
    'A financial source was shared with this Space', 'financial_source', p_source_id);
end;
$$;

revoke all on function public.allocate_source_to_space(uuid, uuid, text, boolean, timestamptz) from public;
grant execute on function public.allocate_source_to_space(uuid, uuid, text, boolean, timestamptz) to authenticated;

-- set_source_space_link_status: pause / resume / revoke one share link.
-- Owner-only. Never leaves an active link wider than the source's setting.
create or replace function public.set_source_space_link_status(
  p_source_id uuid,
  p_workspace_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
  v_ceiling text;
  v_old_mode text;
  v_new_mode text;
begin
  if p_status not in ('active', 'paused', 'revoked') then
    raise exception 'A share link status must be active, paused, or revoked.';
  end if;

  if not public.owns_financial_source(p_source_id) then
    raise exception 'Only the owner of a financial source can change its sharing.';
  end if;

  -- Row lock: serialises with set_source_visibility, which updates this
  -- row before it walks the links.
  select visibility_mode into v_ceiling from public.financial_sources
  where id = p_source_id for update;

  select status, visibility_mode into v_old, v_old_mode
  from public.source_space_links
  where financial_source_id = p_source_id and workspace_id = p_workspace_id;

  if v_old is null then
    raise exception 'That source is not shared with that Space.';
  end if;

  v_new_mode := v_old_mode;
  if p_status = 'active' then
    if v_ceiling = 'personal_only' then
      raise exception 'This account is private. Share it with the household again to turn sharing back on.';
    end if;
    if v_ceiling = 'share_transactions' then
      v_new_mode := 'share_transactions';
    end if;
  end if;

  update public.source_space_links
  set status = p_status, visibility_mode = v_new_mode, updated_at = now()
  where financial_source_id = p_source_id and workspace_id = p_workspace_id;

  perform public.record_space_audit_event(
    p_workspace_id, 'source.sharing_' || p_status, 'financial_source', p_source_id,
    jsonb_build_object('status', v_old, 'visibility_mode', v_old_mode),
    jsonb_build_object('status', p_status, 'visibility_mode', v_new_mode));
  perform public.record_space_activity(
    p_workspace_id, 'source.sharing_changed',
    'A source''s sharing was set to ' || p_status, 'financial_source', p_source_id);
end;
$$;

revoke all on function public.set_source_space_link_status(uuid, uuid, text) from public;
grant execute on function public.set_source_space_link_status(uuid, uuid, text) to authenticated;

-- ===========================================================================
-- Repair existing rows. The source's visibility_mode is what its owner was
-- shown, so the links are brought down to it (never the other way round):
--   * private source: every active or paused link is revoked;
--   * share_transactions source: every share_account link is narrowed.
-- One audit row per repaired link; actor_user_id is null (no person did
-- this) and metadata.repair names this migration. No space_activity row:
-- the feed is for things members did.
-- ===========================================================================

with bad as (
  select l.id, l.financial_source_id, l.workspace_id, l.status
  from public.source_space_links l
  join public.financial_sources s on s.id = l.financial_source_id
  where s.visibility_mode = 'personal_only'
    and l.status in ('active', 'paused')
  for update of l, s
), fixed as (
  update public.source_space_links l
  set status = 'revoked', updated_at = now()
  from bad
  where l.id = bad.id
  returning bad.financial_source_id, bad.workspace_id, bad.status as old_status
)
insert into public.space_audit_events
  (workspace_id, actor_user_id, event_type, resource_type, resource_id,
   old_value, new_value, metadata)
select workspace_id, null, 'source.sharing_revoked', 'financial_source', financial_source_id,
  jsonb_build_object('status', old_status), jsonb_build_object('status', 'revoked'),
  jsonb_build_object('repair', '20270202000000', 'reason', 'source is personal_only')
from fixed;

with fixed as (
  update public.source_space_links l
  set visibility_mode = 'share_transactions', updated_at = now()
  from public.financial_sources s
  where s.id = l.financial_source_id
    and s.visibility_mode = 'share_transactions'
    and l.visibility_mode = 'share_account'
  returning l.financial_source_id, l.workspace_id
)
insert into public.space_audit_events
  (workspace_id, actor_user_id, event_type, resource_type, resource_id,
   old_value, new_value, metadata)
select workspace_id, null, 'source.visibility_narrowed', 'financial_source', financial_source_id,
  jsonb_build_object('mode', 'share_account'),
  jsonb_build_object('mode', 'share_transactions'),
  jsonb_build_object('repair', '20270202000000', 'reason', 'source is share_transactions')
from fixed;

-- An insight that changed inside the 12-hour quiet window was recorded as "seen" although nobody was
-- told, so it was never sent: an unusual payment soon after any other insight update was lost.
-- Now the signature is stored only when the person is actually notified. A change inside the window
-- stays pending and is sent the first time they open OneLedger after it ends.
--
-- Replaces the function body only (latest body: 20261209000000). Same signature, grants and checks.
-- Rollback: re-run section 3 of 20261209000000_insight_notifications.sql.
create or replace function public.note_insight_change(
  p_workspace_id uuid,
  p_signature text,
  p_headline text,
  p_body text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_told boolean;
begin
  if not public.is_workspace_member(p_workspace_id) then
    raise exception 'not_found_or_forbidden';
  end if;

  -- One statement, so opening the web and the app at the same moment notifies once.
  insert into public.user_insight_state as s
    (user_id, workspace_id, last_signature, last_notified_at, updated_at)
  values
    (auth.uid(), p_workspace_id, p_signature, now(), now())
  on conflict (user_id, workspace_id) do update
    set last_signature = excluded.last_signature,
        last_notified_at = excluded.last_notified_at,
        updated_at = excluded.updated_at
    where s.last_signature is distinct from excluded.last_signature
      and (s.last_notified_at is null or s.last_notified_at < now() - interval '12 hours')
  returning true into v_told;

  if v_told is not true then
    return false;
  end if;

  perform public.enqueue_notification(
    p_workspace_id,
    array[auth.uid()],
    null,
    'insight.forecast_update',
    p_headline,
    p_body,
    'forecast',
    null,
    '{}'::jsonb
  );
  return true;
end;
$$;

revoke all on function public.note_insight_change(uuid, text, text, text) from public, anon;
grant execute on function public.note_insight_change(uuid, text, text, text) to authenticated;

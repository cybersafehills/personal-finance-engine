-- A signed-out phone must stop receiving the previous person's alerts, even when the
-- sign-out happened with no connection (docs/mobile-push.md, "Signing out").
--
-- Before this, only the signed-in owner could remove a phone's push token, so a phone
-- that signed out offline, or whose session the server ended, had no way to remove it.
--
--   1. Each registration stores the hash of a random secret made on the phone. A phone
--      that has signed out can present the token and that secret to remove its own row,
--      with no session. Registering again replaces the hash, so a late revocation from
--      the previous person never touches the next person's row.
--   2. Each registration records the sign-in session it belongs to. Nothing is sent to
--      a phone whose session has ended (signed out, revoked, password changed).

alter table public.push_devices
  add column revoke_hash text,
  add column session_id uuid;

comment on column public.push_devices.revoke_hash is
  'SHA-256 of a random secret held only by the phone. Presenting token + secret removes the row without a session.';
comment on column public.push_devices.session_id is
  'auth.sessions id of the sign-in that registered the phone. Nothing is sent once that session is gone. Null only for rows older than 20270313000000.';

-- The signature gains a parameter. Dropped first: two overloads would be ambiguous to
-- the API. Phones that still send two arguments keep working.
drop function public.register_push_device(text, text);
create function public.register_push_device(
  p_token text,
  p_platform text,
  p_revoke_secret text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_hash text;
begin
  if v_uid is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if p_token is null
    or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$' then
    raise exception 'Push token is invalid.' using errcode = '22023';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios') then
    raise exception 'Platform is invalid.' using errcode = '22023';
  end if;
  if p_revoke_secret is not null then
    if p_revoke_secret !~ '^[0-9a-f]{64}$' then
      raise exception 'Revocation secret is invalid.' using errcode = '22023';
    end if;
    v_hash := encode(sha256(convert_to(p_revoke_secret, 'UTF8')), 'hex');
  end if;

  insert into public.push_devices as d (user_id, expo_push_token, platform, revoke_hash, session_id)
  values (v_uid, p_token, p_platform, v_hash, nullif(auth.jwt() ->> 'session_id', '')::uuid)
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        revoke_hash = excluded.revoke_hash,
        session_id = excluded.session_id,
        last_seen_at = now(),
        disabled_at = null,
        disabled_reason = null,
        -- A token that moves to a different account (someone else signed in
        -- on the same phone) starts fresh, so the new owner is never sent
        -- anything from before they registered.
        created_at = case
          when d.user_id <> excluded.user_id then now()
          else d.created_at
        end
  returning d.id into v_id;

  -- Bound the rows one account can hold: keep the 10 most recently seen.
  delete from public.push_devices x
  where x.user_id = v_uid
    and x.id not in (
      select k.id
      from public.push_devices k
      where k.user_id = v_uid
      order by k.last_seen_at desc, k.id
      limit 10
    );

  return v_id;
end;
$$;
revoke all on function public.register_push_device(text, text, text) from public, anon;
grant execute on function public.register_push_device(text, text, text) to authenticated;

-- Open to a signed-out phone. It can only remove one row, needs a 256-bit secret, and
-- answers the same whether or not a row matched.
create function public.revoke_push_device(p_token text, p_secret text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_devices
  where expo_push_token = p_token
    and revoke_hash = encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
$$;
revoke all on function public.revoke_push_device(text, text) from public;
grant execute on function public.revoke_push_device(text, text) to anon, authenticated;

-- Internal to the sender below.
create function public.push_device_session_live(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_session_id is null or exists (
    select 1 from auth.sessions s
    where s.id = p_session_id and (s.not_after is null or s.not_after > now())
  );
$$;
revoke all on function public.push_device_session_live(uuid) from public, anon, authenticated;

-- Same body as 20270207000000, plus the session check on the two device lookups.
create or replace function public.claim_notification_pushes(
  p_claim_token uuid,
  p_limit integer default 50,
  p_lease_seconds integer default 300
)
returns table (
  id uuid,
  title text,
  body text,
  event_key text,
  resource_type text,
  resource_id uuid,
  tokens text[]
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_claim_token is null then
    raise exception 'A claim token is required.';
  end if;

  return query
  with candidates as (
    select n.id
    from public.notifications n
    where n.channel = 'in_app'
      and n.push_sent_at is null
      and n.read_at is null
      and n.created_at > now() - interval '24 hours'
      and n.push_attempts < 5
      and exists (
        select 1
        from public.push_devices d
        where d.user_id = n.user_id
          and d.disabled_at is null
          and public.push_device_session_live(d.session_id)
          and d.created_at <= n.created_at
      )
      and (
        n.push_claim_token is null
        or n.push_claimed_at < now() - make_interval(
          secs => greatest(30, least(coalesce(p_lease_seconds, 300), 3600))
        )
      )
      -- Revalidated at dispatch: opt-out, switches, campaign status and
      -- quiet hours are all evaluated now, not when the row was created.
      and public.notification_push_allowed(n.user_id, n.event_key, n.engagement, n.campaign_key)
    order by n.created_at
    for update of n skip locked
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ), claimed as (
    update public.notifications n
    set push_claim_token = p_claim_token,
        push_claimed_at = now(),
        push_attempts = n.push_attempts + 1
    from candidates c
    where n.id = c.id
    returning n.id, n.user_id, n.title, n.body, n.event_key, n.push_safe,
      n.resource_type, n.resource_id, n.created_at
  )
  select
    c.id,
    pt.title,
    pt.body,
    c.event_key,
    c.resource_type,
    c.resource_id,
    coalesce(
      (
        select array_agg(d.expo_push_token order by d.last_seen_at desc)
        from public.push_devices d
        where d.user_id = c.user_id
          and d.disabled_at is null
          and public.push_device_session_live(d.session_id)
          and d.created_at <= c.created_at
      ),
      array[]::text[]
    )
  from claimed c
  cross join lateral public.notification_push_text(
    (public.notification_settings_for(c.user_id)).push_privacy,
    c.event_key, c.push_safe, c.title, c.body) pt;
end;
$$;

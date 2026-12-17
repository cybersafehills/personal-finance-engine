-- Referral attribution only. No credits, discounts, subscription mutations or
-- customer funds. Rewards cannot be activated through this migration/API.
create table public.referral_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  enabled boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  max_referrals integer not null default 1000 check (max_referrals between 1 and 1000000),
  reward_mode text not null default 'disabled' check (reward_mode = 'disabled'),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.referral_campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  code text not null unique default encode(extensions.gen_random_bytes(16), 'hex') check (code ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);
create table public.referral_attributions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.referral_campaigns(id) on delete cascade,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null unique references auth.users(id) on delete cascade,
  status text not null default 'attributed' check (status in ('attributed', 'qualified', 'rejected', 'revoked')),
  reward_status text not null default 'disabled' check (reward_status = 'disabled'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (referrer_id <> invitee_id)
);
create index referral_attributions_campaign on public.referral_attributions(campaign_id);
create index referral_attributions_referrer on public.referral_attributions(referrer_id, created_at desc);
create table public.referral_events (
  id uuid primary key default gen_random_uuid(),
  attribution_id uuid not null references public.referral_attributions(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('attributed', 'qualified', 'rejected', 'revoked')),
  created_at timestamptz not null default now()
);
alter table public.referral_campaigns enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referral_attributions enable row level security;
alter table public.referral_events enable row level security;
-- Only the code owner can retrieve a share code. Invitee identity is NEVER
-- returned to the referrer: their dashboard gets grouped counts through RPC.
create policy referral_codes_own on public.referral_codes for select to authenticated using (user_id = (select auth.uid()));
create policy referral_attributions_own on public.referral_attributions for select to authenticated using (invitee_id = (select auth.uid()));
create policy referral_events_own on public.referral_events for select to authenticated using (
  exists (select 1 from public.referral_attributions a where a.id = attribution_id and a.invitee_id = (select auth.uid()))
);
revoke all on public.referral_campaigns, public.referral_codes, public.referral_attributions, public.referral_events from anon, authenticated;
grant select on public.referral_codes, public.referral_attributions, public.referral_events to authenticated;
grant select, insert, update, delete on public.referral_campaigns, public.referral_codes, public.referral_attributions, public.referral_events to service_role;

-- Campaigns are deliberately not seeded; the console can create paused
-- attribution campaigns. It cannot configure/activate rewards.
create function public.my_referral_summary() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.referral_campaigns%rowtype; v_code text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into c from public.referral_campaigns where enabled and starts_at <= now() and (ends_at is null or ends_at > now()) order by starts_at desc, id limit 1;
  if not found then return jsonb_build_object('available', false, 'rewards_enabled', false); end if;
  insert into public.referral_codes(campaign_id, user_id) values (c.id, auth.uid()) on conflict (campaign_id, user_id) do nothing;
  select code into v_code from public.referral_codes where campaign_id = c.id and user_id = auth.uid();
  return jsonb_build_object('available', true, 'campaign', c.name, 'code', v_code, 'rewards_enabled', false,
    'history', coalesce((select jsonb_agg(x) from (
      select status, count(*) as count from public.referral_attributions where referrer_id = auth.uid() and campaign_id = c.id group by status
    ) x), '[]'::jsonb));
end; $$;

create function public.claim_referral(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.referral_campaigns%rowtype; r public.referral_codes%rowtype; v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_code is null or p_code !~ '^[0-9a-f]{32}$' then raise exception 'referral_unavailable' using errcode = '22023'; end if;
  -- One attribution per verified new account, across campaigns and devices.
  -- All invalid/old/self/paused claims use the same non-enumerating error.
  perform pg_advisory_xact_lock(hashtextextended('referral-user:' || auth.uid()::text, 0));
  select * into r from public.referral_codes where code = p_code;
  if not found or r.user_id = auth.uid() then raise exception 'referral_unavailable' using errcode = '22023'; end if;
  select * into c from public.referral_campaigns where id = r.campaign_id for update;
  if not c.enabled or c.starts_at > now() or (c.ends_at is not null and c.ends_at <= now()) then
    raise exception 'referral_unavailable' using errcode = '22023';
  end if;
  select id into v_id from public.referral_attributions where invitee_id = auth.uid();
  if found then
    if exists (select 1 from public.referral_attributions where id = v_id and referrer_id = r.user_id and campaign_id = c.id) then return v_id; end if;
    raise exception 'referral_unavailable' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null and created_at >= now() - interval '7 days')
     or (select count(*) from public.referral_attributions where campaign_id = c.id) >= c.max_referrals then
    raise exception 'referral_unavailable' using errcode = '22023';
  end if;
  insert into public.referral_attributions(campaign_id, referrer_id, invitee_id) values(c.id, r.user_id, auth.uid()) returning id into v_id;
  insert into public.referral_events(attribution_id, actor_id, event_type) values(v_id, auth.uid(), 'attributed');
  return v_id;
end; $$;

-- Reuse console RBAC and MFA, including its existing append-only audit log.
insert into public.console_role_permissions(role, permission)
values ('platform_owner','view_referrals'), ('platform_admin','view_referrals'),
       ('platform_owner','manage_referrals'), ('platform_admin','manage_referrals')
on conflict do nothing;

create function public.console_referrals() returns jsonb
language plpgsql security definer set search_path = public stable as $$
begin
  perform public.console_assert('view_referrals');
  return jsonb_build_object('rewards_enabled', false,
    'campaigns', coalesce((select jsonb_agg(x) from (select * from public.referral_campaigns order by created_at desc limit 50) x), '[]'::jsonb),
    'attributions', coalesce((select jsonb_agg(x) from (select id, campaign_id, status, reward_status, created_at from public.referral_attributions order by created_at desc limit 100) x), '[]'::jsonb));
end; $$;

create function public.console_set_referral_campaign(p_id uuid, p_name text, p_enabled boolean, p_max_referrals integer default 1000) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_role text;
begin
  v_role := public.console_assert('manage_referrals');
  if p_name is null or length(trim(p_name)) not between 1 and 80 or trim(p_name) ~ '[[:cntrl:]]' or p_enabled is null or p_max_referrals is null or p_max_referrals not between 1 and 1000000 then
    raise exception 'invalid_campaign' using errcode = '22023';
  end if;
  if p_id is null then
    -- New campaigns always start paused, even if a caller submits true.
    insert into public.referral_campaigns(name, max_referrals) values(trim(p_name), p_max_referrals) returning id into v_id;
  else
    update public.referral_campaigns set name = trim(p_name), enabled = p_enabled, max_referrals = p_max_referrals where id = p_id returning id into v_id;
    if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  end if;
  insert into public.console_audit_events(actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
    values(auth.uid(), v_role, 'referral.campaign_updated', 'referral_campaign', v_id::text, 'success', jsonb_build_object('rewards_enabled', false));
  return v_id;
end; $$;

create function public.console_review_referral(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.referral_attributions%rowtype; v_role text;
begin
  v_role := public.console_assert('manage_referrals');
  select * into a from public.referral_attributions where id = p_id for update;
  if not found then raise exception 'referral_not_found' using errcode = 'P0002'; end if;
  if a.status = p_status then return; end if;
  if p_status is null or not ((a.status = 'attributed' and p_status in ('qualified', 'rejected')) or (a.status = 'qualified' and p_status = 'revoked')) then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;
  update public.referral_attributions set status = p_status, updated_at = now() where id = p_id;
  insert into public.referral_events(attribution_id, actor_id, event_type) values(p_id, auth.uid(), p_status);
  insert into public.console_audit_events(actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
    values(auth.uid(), v_role, 'referral.' || p_status, 'referral', p_id::text, 'success', jsonb_build_object('rewards_enabled', false));
end; $$;

revoke all on function public.my_referral_summary(), public.claim_referral(text), public.console_referrals(), public.console_set_referral_campaign(uuid,text,boolean,integer), public.console_review_referral(uuid,text) from public;
grant execute on function public.my_referral_summary(), public.claim_referral(text), public.console_referrals(), public.console_set_referral_campaign(uuid,text,boolean,integer), public.console_review_referral(uuid,text) to authenticated, service_role;

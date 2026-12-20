-- All send/confirm/mutation entry points are server-only. The existing SMS flag
-- remains a deployment eligibility gate; this singleton is the live stop switch.
create table public.phone_sms_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  currency text not null default 'RWF' check (currency ~ '^[A-Z]{3}$'),
  daily_cap_minor bigint not null default 0 check (daily_cap_minor >= 0),
  max_charge_minor bigint not null default 0 check (max_charge_minor >= 0),
  daily_send_cap integer not null default 100 check (daily_send_cap > 0),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0)
);
insert into public.phone_sms_control default values;

-- Pseudonymous quota evidence survives account deletion. The challenge itself
-- still belongs to the account and is erased by its existing FK.
create table public.phone_sms_operations (
  id uuid primary key,
  user_key text not null,
  number_key text not null,
  network_key text not null,
  created_at timestamptz not null default now(),
  state text not null default 'reserved' check (state in ('reserved','dispatching','accepted','not_sent','unknown')),
  maximum_charge bigint not null check (maximum_charge > 0),
  currency text not null,
  actual_charge bigint check (actual_charge >= 0),
  provider_id text unique,
  finished_at timestamptz,
  delivery text check (delivery in ('ACCEPTED','EXPIRED','DELIVRD','UNDELIV','REJECTED','UNKNOWN')),
  delivery_at timestamptz
);
create index phone_sms_operations_user on public.phone_sms_operations(user_key, created_at);
create index phone_sms_operations_number on public.phone_sms_operations(number_key, created_at);
create index phone_sms_operations_network on public.phone_sms_operations(network_key, created_at);
create index phone_sms_operations_time on public.phone_sms_operations(created_at);

create table public.phone_sms_checks (
  user_key text not null,
  number_key text not null,
  network_key text not null,
  created_at timestamptz not null default now()
);
create index phone_sms_checks_time on public.phone_sms_checks(created_at);
create index phone_sms_checks_user on public.phone_sms_checks(user_key, created_at);
create index phone_sms_checks_number on public.phone_sms_checks(number_key, created_at);
create index phone_sms_checks_network on public.phone_sms_checks(network_key, created_at);

create table public.phone_sms_receipts (
  provider_id text primary key,
  delivery text not null check (delivery in ('ACCEPTED','EXPIRED','DELIVRD','UNDELIV','REJECTED','UNKNOWN')),
  delivery_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.phone_sms_control enable row level security;
alter table public.phone_sms_operations enable row level security;
alter table public.phone_sms_checks enable row level security;
alter table public.phone_sms_receipts enable row level security;
select public.enforce_session_assurance_on('public.phone_sms_control');
select public.enforce_session_assurance_on('public.phone_sms_operations');
select public.enforce_session_assurance_on('public.phone_sms_checks');
select public.enforce_session_assurance_on('public.phone_sms_receipts');
revoke all on public.phone_sms_control, public.phone_sms_operations, public.phone_sms_checks, public.phone_sms_receipts from public, anon, authenticated;
grant select, update on public.phone_sms_control to service_role;
grant all on public.phone_sms_operations, public.phone_sms_checks, public.phone_sms_receipts to service_role;

-- Existing challenges cannot be replayed across deployment versions. Latest
-- proof wins for any historical duplicates, leaving displaced accounts to
-- choose their own primary again after sign-in.
update public.phone_verification_codes set consumed_at = now() where consumed_at is null;
delete from public.user_phone_numbers p using public.user_phone_numbers q
where p.msisdn = q.msisdn and (p.verified_at, p.id) < (q.verified_at, q.id);
create unique index user_phone_numbers_current_association on public.user_phone_numbers(msisdn);
revoke execute on function public.start_phone_verification(uuid,text,text), public.check_phone_verification(uuid,uuid,text) from service_role;
revoke execute on function public.set_primary_phone_number(uuid), public.remove_phone_number(uuid) from authenticated;

alter table public.mfa_security_notices drop constraint mfa_security_notices_kind_check;
alter table public.mfa_security_notices add constraint mfa_security_notices_kind_check
  check (kind in ('reset_requested','reset_approved','reset_withdrawn','phone_primary_changed','phone_association_changed'));

-- A short common transaction lock orders all changes, including a recycled
-- number affecting two accounts and final budget reservation. Never held over
-- provider I/O. No lease can be stolen once a worker claimed dispatch.
create function public.reserve_phone_sms(p_id uuid, p_user uuid, p_msisdn text, p_hash text,
  p_user_key text, p_number_key text, p_network_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  c public.phone_sms_control;
  op public.phone_sms_operations;
  v_now timestamptz := clock_timestamp();
  v_day timestamptz := date_trunc('day', v_now at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  v_last timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  select * into c from public.phone_sms_control where singleton for update;
  if not found or not c.enabled or c.max_charge_minor <= 0 or c.daily_cap_minor <= 0 then
    return jsonb_build_object('status','disabled');
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_msisdn is null or p_msisdn !~ '^2507[2389][0-9]{7}$' then
    return jsonb_build_object('status','invalid');
  end if;
  select * into op from public.phone_sms_operations where id = p_id;
  if found then
    if op.user_key <> p_user_key or op.number_key <> p_number_key then
      return jsonb_build_object('status','invalid');
    end if;
    return jsonb_build_object('status',op.state,'id',op.id);
  end if;
  -- Expire only unclaimed reservations; claimed/ambiguous work remains charged
  -- conservatively until reconciled. Late dispatch cannot claim expired work.
  update public.phone_sms_operations set state='not_sent', actual_charge=0, finished_at=v_now
    where state='reserved' and created_at <= v_now - interval '10 minutes';
  if exists(select 1 from public.user_phone_numbers where user_id=p_user and msisdn=p_msisdn) then
    return jsonb_build_object('status','already_verified');
  end if;
  if (select count(*) from public.user_phone_numbers where user_id=p_user) >= 3 then
    return jsonb_build_object('status','too_many_numbers');
  end if;
  if exists(select 1 from public.phone_sms_operations where number_key=p_number_key and state='dispatching') then
    return jsonb_build_object('status','wait','retry_after',60);
  end if;
  select max(created_at) into v_last from public.phone_sms_operations where user_key=p_user_key;
  if v_last > v_now - interval '60 seconds' then
    return jsonb_build_object('status','wait','retry_after',greatest(1,ceil(extract(epoch from v_last + interval '60 seconds' - v_now))));
  end if;
  if (select count(*) from public.phone_sms_operations where user_key=p_user_key and created_at > v_now-interval '1 hour' and state <> 'not_sent') >= 5
    or (select count(*) from public.phone_sms_operations where user_key=p_user_key and created_at > v_now-interval '24 hours' and state <> 'not_sent') >= 10
    or (select count(*) from public.phone_sms_operations where number_key=p_number_key and created_at > v_now-interval '24 hours' and state <> 'not_sent') >= 5
    or (select count(*) from public.phone_sms_operations where network_key=p_network_key and created_at > v_now-interval '1 hour') >= 10
    or (select count(*) from public.phone_sms_operations where network_key=p_network_key and created_at > v_now-interval '24 hours') >= 25
    or (select count(*) from public.phone_sms_operations where user_key=p_user_key and created_at > v_now-interval '1 hour') >= 10
    or (select count(*) from public.phone_sms_operations where number_key=p_number_key and created_at > v_now-interval '24 hours') >= 10
    or (select count(*) from public.phone_sms_operations where created_at >= v_day) >= c.daily_send_cap
    or (select coalesce(sum(coalesce(actual_charge,maximum_charge)),0) from public.phone_sms_operations
         where created_at >= v_day or state in ('reserved','dispatching','unknown') or (state='accepted' and actual_charge is null)) + c.max_charge_minor > c.daily_cap_minor
  then return jsonb_build_object('status','limit'); end if;
  update public.phone_verification_codes set consumed_at=v_now where user_id=p_user and msisdn=p_msisdn and consumed_at is null;
  insert into public.phone_verification_codes(id,user_id,msisdn,code_hash,expires_at)
    values(p_id,p_user,p_msisdn,p_hash,v_now+interval '10 minutes');
  insert into public.phone_sms_operations(id,user_key,number_key,network_key,maximum_charge,currency)
    values(p_id,p_user_key,p_number_key,p_network_key,c.max_charge_minor,c.currency);
  return jsonb_build_object('status','reserved_new','id',p_id);
end $$;

create function public.claim_phone_sms(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  if not exists(select 1 from public.phone_sms_control where singleton and enabled for update) then return false; end if;
  update public.phone_sms_operations set state='dispatching' where id=p_id and state='reserved'
    and exists(select 1 from public.phone_verification_codes where id=p_id and consumed_at is null and expires_at > clock_timestamp());
  return found;
end $$;

create function public.finish_phone_sms(p_id uuid, p_state text, p_provider_id text, p_charge bigint)
returns void language plpgsql set search_path = '' as $$
declare op public.phone_sms_operations;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  if p_state not in ('accepted','not_sent','unknown') then raise exception 'invalid_sms_state'; end if;
  select * into op from public.phone_sms_operations where id=p_id and state='dispatching' for update;
  if not found then return; end if;
  update public.phone_sms_operations set state=p_state, provider_id=p_provider_id,
    actual_charge=case when p_state='not_sent' then 0 when p_state='accepted' then p_charge else null end,
    finished_at=clock_timestamp() where id=p_id;
  if p_state='not_sent' then
    update public.phone_verification_codes set consumed_at=clock_timestamp() where id=p_id and consumed_at is null;
  end if;
  if p_state='accepted' and p_charge is not null and p_charge <= op.maximum_charge then
    update public.phone_sms_control set consecutive_failures=0 where singleton;
  else
    update public.phone_sms_control set consecutive_failures=consecutive_failures+1,
      enabled=enabled and consecutive_failures+1 < 3 and not (p_state='accepted' and (p_charge is null or p_charge > op.maximum_charge)) where singleton;
  end if;
  update public.phone_sms_operations o set delivery=r.delivery,delivery_at=r.delivery_at
    from public.phone_sms_receipts r where o.id=p_id and r.provider_id=o.provider_id;
end $$;

create function public.record_phone_sms_receipt(p_provider_id text, p_delivery text, p_at timestamptz)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  insert into public.phone_sms_receipts(provider_id,delivery,delivery_at) values(p_provider_id,p_delivery,p_at)
    on conflict(provider_id) do update set delivery=excluded.delivery, delivery_at=excluded.delivery_at
    where excluded.delivery_at > public.phone_sms_receipts.delivery_at and public.phone_sms_receipts.delivery <> 'DELIVRD';
  update public.phone_sms_operations o set delivery=r.delivery,delivery_at=r.delivery_at
    from public.phone_sms_receipts r where o.provider_id=p_provider_id and r.provider_id=o.provider_id;
end $$;

create function public.confirm_phone_sms(p_user uuid, p_id uuid, p_match boolean, p_recent boolean,
  p_user_key text,p_number_key text,p_network_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_code public.phone_verification_codes;
  v_phone public.user_phone_numbers;
  v_previous public.user_phone_numbers;
  v_primary boolean;
  v_now timestamptz := clock_timestamp();
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  select * into v_code from public.phone_verification_codes where id=p_id and user_id=p_user for update;
  if not found or v_code.consumed_at is not null or v_code.expires_at <= v_now
    or not exists(select 1 from public.phone_sms_operations where id=p_id and state in ('accepted','unknown','dispatching')) then
    return jsonb_build_object('status','expired');
  end if;
  if not exists(select 1 from public.phone_sms_control where singleton and enabled) then return jsonb_build_object('status','disabled'); end if;
  if v_code.attempts >= 5 then return jsonb_build_object('status','locked'); end if;
  if (select count(*) from public.phone_sms_checks where user_key=p_user_key and created_at > v_now-interval '1 hour') >= 15
    or (select count(*) from public.phone_sms_checks where number_key=p_number_key and created_at > v_now-interval '24 hours') >= 20
    or (select count(*) from public.phone_sms_checks where network_key=p_network_key and created_at > v_now-interval '1 hour') >= 60
    then return jsonb_build_object('status','limit'); end if;
  if p_match is distinct from true then
    insert into public.phone_sms_checks(user_key,number_key,network_key) values(p_user_key,p_number_key,p_network_key);
    update public.phone_verification_codes set attempts=attempts+1 where id=p_id;
    return jsonb_build_object('status',case when v_code.attempts=4 then 'locked' else 'wrong' end,'attempts_left',4-v_code.attempts);
  end if;
  if (select count(*) from public.user_phone_numbers where user_id=p_user) >= 3 then return jsonb_build_object('status','too_many_numbers'); end if;
  v_primary := not exists(select 1 from public.user_phone_numbers where user_id=p_user);
  if v_primary and p_recent is distinct from true then return jsonb_build_object('status','reauth'); end if;
  select * into v_previous from public.user_phone_numbers where msisdn=v_code.msisdn;
  if found and v_previous.user_id <> p_user then
    delete from public.user_phone_numbers where id=v_previous.id;
    insert into public.mfa_security_notices(user_id,kind,email)
      select id,'phone_association_changed',email from auth.users where id=v_previous.user_id and email is not null;
  end if;
  -- Invalidate competing proof after a successful ownership change.
  update public.phone_verification_codes set consumed_at=v_now where msisdn=v_code.msisdn and consumed_at is null;
  insert into public.user_phone_numbers(user_id,msisdn,is_primary) values(p_user,v_code.msisdn,v_primary)
    returning * into v_phone;
  if v_primary then
    insert into public.mfa_security_notices(user_id,kind,email)
      select id,'phone_primary_changed',email from auth.users where id=p_user and email is not null;
  end if;
  return jsonb_build_object('status','verified','phone_id',v_phone.id,'is_primary',v_phone.is_primary);
end $$;

create function public.change_verified_phone(p_user uuid,p_id uuid,p_action text,p_recent boolean)
returns text language plpgsql set search_path = '' as $$
declare v_phone public.user_phone_numbers;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  if not exists(select 1 from public.phone_sms_control where singleton and enabled) then return 'disabled'; end if;
  select * into v_phone from public.user_phone_numbers where id=p_id and user_id=p_user for update;
  if not found or (p_action is null or p_action not in ('primary','remove')) then return 'invalid'; end if;
  if (p_action='primary' or v_phone.is_primary) and p_recent is distinct from true then return 'reauth'; end if;
  if p_action='primary' then
    if v_phone.is_primary then return 'ok'; end if;
    update public.user_phone_numbers set is_primary=false where user_id=p_user and is_primary;
    update public.user_phone_numbers set is_primary=true where id=p_id;
  else
    delete from public.user_phone_numbers where id=p_id;
    if v_phone.is_primary then
      update public.user_phone_numbers set is_primary=true where id=(select id from public.user_phone_numbers where user_id=p_user order by created_at,id limit 1);
    end if;
  end if;
  if p_action='primary' or v_phone.is_primary then
    insert into public.mfa_security_notices(user_id,kind,email)
      select id,'phone_primary_changed',email from auth.users where id=p_user and email is not null;
  end if;
  return 'ok';
end $$;

create function public.purge_phone_sms_history()
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  delete from public.phone_verification_codes where expires_at < now()-interval '24 hours';
  delete from public.phone_sms_checks where created_at < now()-interval '24 hours';
  delete from public.phone_sms_receipts where created_at < now()-interval '30 days';
  delete from public.phone_sms_operations where created_at < now()-interval '30 days'
    and state in ('accepted','not_sent') and actual_charge is not null;
end $$;

revoke all on function public.reserve_phone_sms(uuid,uuid,text,text,text,text,text), public.claim_phone_sms(uuid),
 public.finish_phone_sms(uuid,text,text,bigint), public.record_phone_sms_receipt(text,text,timestamptz),
 public.confirm_phone_sms(uuid,uuid,boolean,boolean,text,text,text), public.change_verified_phone(uuid,uuid,text,boolean),
 public.purge_phone_sms_history() from public, anon, authenticated;
grant execute on function public.reserve_phone_sms(uuid,uuid,text,text,text,text,text), public.claim_phone_sms(uuid),
 public.finish_phone_sms(uuid,text,text,bigint), public.record_phone_sms_receipt(text,text,timestamptz),
 public.confirm_phone_sms(uuid,uuid,boolean,boolean,text,text,text), public.change_verified_phone(uuid,uuid,text,boolean),
 public.purge_phone_sms_history() to service_role;

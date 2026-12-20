-- A recovery request binds its UUID to the original operation exactly once.
-- Bound alias storage, and validate both original and recovered keys under the
-- same lock used by reservation, so a UUID cannot alias two payloads.
alter table public.phone_sms_operations add column resume_keys uuid[] not null default '{}' check(cardinality(resume_keys)<=10);
create index phone_sms_operation_resume_keys on public.phone_sms_operations using gin(resume_keys);
revoke execute on function public.resume_phone_sms(uuid,text) from service_role;
create function public.resume_phone_sms(p_user uuid,p_msisdn text,p_id uuid,p_user_key text,p_number_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare op public.phone_sms_operations; v_now timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2',0));
  v_now := clock_timestamp();
  select * into op from public.phone_sms_operations where id=p_id or resume_keys @> array[p_id];
  if found then
    if op.user_key<>p_user_key or op.number_key<>p_number_key then return jsonb_build_object('status','invalid'); end if;
    if exists(select 1 from public.user_phone_numbers where user_id=p_user and msisdn=p_msisdn) then return jsonb_build_object('status','already_verified'); end if;
    if op.state='reserved' and op.created_at<=v_now-interval '10 minutes' then
      update public.phone_sms_operations set state='not_sent',actual_charge=0,finished_at=v_now where id=op.id;
      return jsonb_build_object('status','not_sent');
    end if;
    if op.state='not_sent' then return jsonb_build_object('status','not_sent'); end if;
    if not exists(select 1 from public.phone_verification_codes where id=op.id and user_id=p_user and consumed_at is null and expires_at>v_now) then return jsonb_build_object('status','expired'); end if;
  else
    select o.* into op from public.phone_sms_operations o join public.phone_verification_codes c using(id)
      where c.user_id=p_user and c.msisdn=p_msisdn and c.consumed_at is null and c.expires_at>v_now
        and o.state in ('accepted','dispatching','unknown') order by c.created_at desc limit 1;
    if not found then return null; end if;
    if cardinality(op.resume_keys)>=10 then return jsonb_build_object('status','limit'); end if;
    update public.phone_sms_operations set resume_keys=array_append(resume_keys,p_id) where id=op.id;
  end if;
  return jsonb_build_object('id',op.id,'status',op.state,'retry_after',greatest(0,ceil(extract(epoch from op.created_at+interval '60 seconds'-v_now))));
end $$;
revoke all on function public.resume_phone_sms(uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.resume_phone_sms(uuid,text,uuid,text,text) to service_role;

create or replace function public.reserve_phone_sms(p_id uuid, p_user uuid, p_msisdn text, p_hash text,
  p_user_key text, p_number_key text, p_network_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  c public.phone_sms_control;
  op public.phone_sms_operations;
  v_now timestamptz;
  v_day timestamptz;
  v_last timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  v_now := clock_timestamp();
  v_day := date_trunc('day', v_now at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  select * into c from public.phone_sms_control where singleton for update;
  if not found or not c.enabled or c.max_charge_minor <= 0 or c.daily_cap_minor <= 0 then
    return jsonb_build_object('status','disabled');
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_msisdn is null or p_msisdn !~ '^2507[2389][0-9]{7}$' then
    return jsonb_build_object('status','invalid');
  end if;
  -- Expire only unclaimed reservations; claimed/ambiguous work remains charged
  -- conservatively until reconciled. Late dispatch cannot claim expired work.
  update public.phone_sms_operations set state='not_sent', actual_charge=0, finished_at=v_now
    where state='reserved' and created_at <= v_now - interval '10 minutes';
  select * into op from public.phone_sms_operations where id = p_id or resume_keys @> array[p_id];
  if found then
    if op.user_key <> p_user_key or op.number_key <> p_number_key then
      return jsonb_build_object('status','invalid');
    end if;
    if exists(select 1 from public.user_phone_numbers where user_id=p_user and msisdn=p_msisdn) then
      return jsonb_build_object('status','already_verified');
    end if;
    if op.state <> 'not_sent' and not exists(select 1 from public.phone_verification_codes where id=op.id and user_id=p_user and consumed_at is null and expires_at > v_now) then
      return jsonb_build_object('status','expired');
    end if;
    return jsonb_build_object('status',op.state,'id',op.id);
  end if;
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

create or replace function public.claim_phone_sms(p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare c public.phone_sms_control; op public.phone_sms_operations; v_now timestamptz; v_day timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  v_now := clock_timestamp();
  v_day := date_trunc('day', v_now at time zone 'Africa/Kigali') at time zone 'Africa/Kigali';
  select * into c from public.phone_sms_control where singleton for update;
  if not found or not c.enabled then return false; end if;
  select * into op from public.phone_sms_operations where id=p_id and state='reserved' for update;
  if not found or op.maximum_charge < c.max_charge_minor or op.currency<>c.currency then return false; end if;
  -- Reservations and dispatched sends share one lock. Re-check the rolling
  -- successful-send and abuse limits against other operations at actual claim.
  if exists(select 1 from public.phone_sms_operations where id<>p_id and number_key=op.number_key and state='dispatching')
    or exists(select 1 from public.phone_sms_operations where id<>p_id and user_key=op.user_key and dispatched_at > v_now-interval '60 seconds')
    or (select count(*) from public.phone_sms_operations where id<>p_id and user_key=op.user_key and created_at>v_now-interval '1 hour' and state<>'not_sent')>=5
    or (select count(*) from public.phone_sms_operations where id<>p_id and user_key=op.user_key and created_at>v_now-interval '24 hours' and state<>'not_sent')>=10
    or (select count(*) from public.phone_sms_operations where id<>p_id and number_key=op.number_key and created_at>v_now-interval '24 hours' and state<>'not_sent')>=5
    or (select count(*) from public.phone_sms_operations where id<>p_id and network_key=op.network_key and created_at>v_now-interval '1 hour')>=10
    or (select count(*) from public.phone_sms_operations where id<>p_id and network_key=op.network_key and created_at>v_now-interval '24 hours')>=25
    or (select count(*) from public.phone_sms_operations where id<>p_id and user_key=op.user_key and created_at>v_now-interval '1 hour')>=10
    or (select count(*) from public.phone_sms_operations where id<>p_id and number_key=op.number_key and created_at>v_now-interval '24 hours')>=10
    or (select count(*) from public.phone_sms_operations where id<>p_id and created_at>=v_day)>=c.daily_send_cap
    or (select coalesce(sum(coalesce(actual_charge,maximum_charge)),0) from public.phone_sms_operations
        where id<>p_id and (created_at>=v_day or state in ('reserved','dispatching','unknown') or (state='accepted' and actual_charge is null)))+op.maximum_charge>c.daily_cap_minor
  then
    update public.phone_sms_operations set state='not_sent',actual_charge=0,finished_at=v_now where id=p_id;
    update public.phone_verification_codes set consumed_at=v_now where id=p_id and consumed_at is null;
    return false;
  end if;
  update public.phone_sms_operations set state='dispatching',created_at=v_now,dispatched_at=v_now
    where id=p_id and state='reserved' and exists(select 1 from public.phone_verification_codes where id=p_id and consumed_at is null and expires_at>v_now);
  return found;
end $$;

create or replace function public.reconcile_phone_sms(p_id uuid,p_kind text,p_provider_id text,p_charge bigint)
returns boolean language plpgsql set search_path = '' as $$
declare op public.phone_sms_operations; v_now timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  v_now := clock_timestamp();
  select * into op from public.phone_sms_operations where id=p_id for update;
  if not found or op.state not in ('dispatching','unknown','accepted') or (op.state='accepted' and op.actual_charge is not null) then return false; end if;
  if op.state='dispatching' and (op.dispatched_at is null or op.dispatched_at > v_now-interval '30 seconds') then return false; end if;
  if p_kind='execution_ended' and op.state='dispatching' then
    update public.phone_sms_operations set state='unknown',reconciled_at=v_now,reconciliation_kind=p_kind,finished_at=v_now where id=p_id;
    update public.phone_sms_control set consecutive_failures=consecutive_failures+1,enabled=enabled and consecutive_failures+1<3 where singleton;
  elsif p_kind='provider_noncharge' and p_charge=0 and p_provider_id is null then
    update public.phone_sms_operations set state='not_sent',actual_charge=0,reconciled_at=v_now,reconciliation_kind=p_kind,finished_at=v_now where id=p_id;
    update public.phone_verification_codes set consumed_at=v_now where id=p_id and consumed_at is null;
  elsif p_kind='provider_charge' and p_charge>=0 and p_provider_id ~ '^[A-Za-z0-9_-]{1,128}$' then
    update public.phone_sms_operations set state='accepted',actual_charge=p_charge,provider_id=p_provider_id,reconciled_at=v_now,reconciliation_kind=p_kind,finished_at=v_now where id=p_id;
    if p_charge>op.maximum_charge then update public.phone_sms_control set enabled=false where singleton; end if;
    update public.phone_sms_operations o set delivery=r.delivery,delivery_at=r.delivery_at from public.phone_sms_receipts r where o.id=p_id and r.provider_id=o.provider_id;
  else return false; end if;
  return true;
end $$;

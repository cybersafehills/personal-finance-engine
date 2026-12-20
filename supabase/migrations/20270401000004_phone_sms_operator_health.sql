-- Read-only aggregate health for the existing operator-secret pattern. No
-- phone number, challenge ID, HMAC, provider ID or credential is returned.
create function public.phone_sms_health()
returns jsonb language sql stable set search_path = '' as $$
  with bounds as (
    select now() as at, date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali' as starts_at
  ), totals as (
    select
      coalesce(sum(coalesce(o.actual_charge,o.maximum_charge)),0) as exposure,
      coalesce(sum(o.actual_charge),0) as known_charge,
      count(*) filter (where o.created_at >= b.starts_at) as today_attempts,
      count(*) filter (where o.state='accepted' and o.created_at >= b.starts_at) as sent,
      count(*) filter (where o.delivery='DELIVRD' and o.created_at >= b.starts_at) as delivered,
      count(*) filter (where (o.state='not_sent' or o.delivery in ('EXPIRED','UNDELIV','REJECTED')) and o.created_at >= b.starts_at) as failed,
      count(*) filter (where o.state in ('reserved','dispatching')) as pending,
      count(*) filter (where o.state='unknown' or (o.state='accepted' and o.actual_charge is null)) as unknown_charge,
      count(*) filter (where o.state='dispatching' and (o.dispatched_at is null or o.dispatched_at <= b.at - interval '30 seconds')) as stale_dispatch,
      count(*) filter (where o.actual_charge > o.maximum_charge) as overcharge
    from public.phone_sms_operations o cross join bounds b
    where o.created_at >= b.starts_at or o.state in ('reserved','dispatching','unknown') or (o.state='accepted' and o.actual_charge is null)
  ), health as (
    select c.*,t.*, case when c.daily_cap_minor>0 then round(t.exposure*100.0/c.daily_cap_minor,1) end as percent
    from public.phone_sms_control c cross join totals t where c.singleton
  )
  select jsonb_build_object(
    'enabled',enabled,'currency',currency,'dailyCapMinor',daily_cap_minor,
    'exposureMinor',exposure,'knownChargeMinor',known_charge,'percent',percent,
    'attempts',today_attempts,'sent',sent,'delivered',delivered,'failed',failed,
    'pending',pending,'unknownCharge',unknown_charge,'staleDispatch',stale_dispatch,
    'overcharge',overcharge,'consecutiveFailures',consecutive_failures,
    'severity',case
      when stale_dispatch>0 or overcharge>0 or consecutive_failures>=3 or (daily_cap_minor>0 and percent>=100) then 'critical'
      when unknown_charge>0 or percent>=80 then 'warning'
      when percent>=50 then 'notice' else 'ok' end
  ) from health;
$$;
revoke all on function public.phone_sms_health() from public,anon,authenticated;
grant execute on function public.phone_sms_health() to service_role;

-- The scheduled history worker also releases abandoned reservations that never
-- obtained dispatch ownership. A claimed send stays reserved until reconciled.
create or replace function public.purge_phone_sms_history()
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-sms-v2', 0));
  update public.phone_sms_operations set state='not_sent',actual_charge=0,finished_at=now()
    where state='reserved' and created_at<=now()-interval '10 minutes';
  delete from public.phone_verification_codes where expires_at<now()-interval '24 hours';
  delete from public.phone_sms_checks where created_at<now()-interval '24 hours';
  delete from public.phone_sms_receipts where created_at<now()-interval '30 days';
  delete from public.phone_sms_operations where created_at<now()-interval '30 days'
    and state in ('accepted','not_sent') and actual_charge is not null;
end $$;

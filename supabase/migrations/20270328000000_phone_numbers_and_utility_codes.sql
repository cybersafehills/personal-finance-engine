-- Verified mobile numbers, a Space's main electricity meter, and the MTN airtime
-- and electricity USSD codes.
--
-- A number here has been proved by a one-time code sent to it by text message.
-- It is never used to sign in. In Pay, the primary number is "my own number":
-- buying airtime for it dials the code for yourself, any other number dials the
-- code for someone else. profiles.contact_phone stays what it was: typed,
-- unverified, never used to pay.
--
-- The person can read their own numbers and nothing more. Only the server
-- (service_role) can start or check a code, so nobody can mark a number
-- verified from the data API.

create table public.user_phone_numbers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  msisdn text not null check (msisdn ~ '^2507[2389][0-9]{7}$'),
  is_primary boolean not null default false,
  verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint user_phone_numbers_unique unique (user_id, msisdn)
);

create unique index user_phone_numbers_one_primary
  on public.user_phone_numbers (user_id) where is_primary;

comment on table public.user_phone_numbers is
  'Mobile numbers a person proved with a text-message code. One is primary: the phone they transact with. Never a sign-in identifier.';

create table public.phone_verification_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  msisdn text not null check (msisdn ~ '^2507[2389][0-9]{7}$'),
  -- HMAC of the code under a server secret; the code itself is never stored.
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_phone_verification_codes_user
  on public.phone_verification_codes (user_id, created_at desc);
create index idx_phone_verification_codes_msisdn
  on public.phone_verification_codes (msisdn, created_at desc);

comment on table public.phone_verification_codes is
  'One row per text-message code sent. Kept for 24 hours to limit sending. Server only.';

alter table public.user_phone_numbers enable row level security;
alter table public.phone_verification_codes enable row level security;

revoke all on public.user_phone_numbers from public, anon, authenticated;
revoke all on public.phone_verification_codes from public, anon, authenticated;
grant select on public.user_phone_numbers to authenticated;
grant all on public.user_phone_numbers to service_role;
grant all on public.phone_verification_codes to service_role;

create policy user_phone_numbers_select_own on public.user_phone_numbers
  for select to authenticated using (user_id = auth.uid());

select public.enforce_session_assurance_on('public.user_phone_numbers');
select public.enforce_session_assurance_on('public.phone_verification_codes');

-- Record a code that is about to be sent, unless a limit says no. Sending costs
-- money and reaches somebody's phone, so both the person and the number are capped.
create function public.start_phone_verification(p_user uuid, p_msisdn text, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last timestamptz;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-user:' || p_user::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('phone-number:' || p_msisdn, 0));

  delete from public.phone_verification_codes
   where (user_id = p_user or msisdn = p_msisdn)
     and created_at < now() - interval '24 hours';

  if exists (select 1 from public.user_phone_numbers where user_id = p_user and msisdn = p_msisdn) then
    return jsonb_build_object('status', 'already_verified');
  end if;
  if (select count(*) from public.user_phone_numbers where user_id = p_user) >= 3 then
    return jsonb_build_object('status', 'too_many_numbers');
  end if;

  -- A code that was used doesn't make the next one wait: someone who has just
  -- proved one number can add another straight away. The hourly and daily
  -- limits below still count every code.
  select max(created_at) into v_last from public.phone_verification_codes
   where user_id = p_user and consumed_at is null;
  if v_last is not null and v_last > now() - interval '60 seconds' then
    return jsonb_build_object(
      'status', 'wait',
      'retry_after', ceil(extract(epoch from (v_last + interval '60 seconds' - now()))));
  end if;

  if (select count(*) from public.phone_verification_codes
       where user_id = p_user and created_at > now() - interval '1 hour') >= 5
     or (select count(*) from public.phone_verification_codes where user_id = p_user) >= 10
     or (select count(*) from public.phone_verification_codes where msisdn = p_msisdn) >= 5 then
    return jsonb_build_object('status', 'limit');
  end if;

  insert into public.phone_verification_codes (user_id, msisdn, code_hash, expires_at)
  values (p_user, p_msisdn, p_code_hash, now() + interval '10 minutes')
  returning id into v_id;
  return jsonb_build_object('status', 'send', 'id', v_id);
end;
$$;

-- Check a typed code. Five wrong tries spend it. The first number a person
-- proves becomes their primary one.
create function public.check_phone_verification(p_user uuid, p_id uuid, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code public.phone_verification_codes;
  v_phone public.user_phone_numbers;
begin
  perform pg_advisory_xact_lock(hashtextextended('phone-user:' || p_user::text, 0));

  select * into v_code from public.phone_verification_codes
   where id = p_id and user_id = p_user
   for update;
  if not found or v_code.consumed_at is not null or v_code.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_code.attempts >= 5 then
    return jsonb_build_object('status', 'locked');
  end if;
  if v_code.code_hash <> p_code_hash then
    update public.phone_verification_codes set attempts = attempts + 1 where id = v_code.id;
    return jsonb_build_object('status', 'wrong', 'attempts_left', 4 - v_code.attempts);
  end if;

  update public.phone_verification_codes set consumed_at = now() where id = v_code.id;

  select * into v_phone from public.user_phone_numbers
   where user_id = p_user and msisdn = v_code.msisdn;
  if not found then
    if (select count(*) from public.user_phone_numbers where user_id = p_user) >= 3 then
      return jsonb_build_object('status', 'too_many_numbers');
    end if;
    insert into public.user_phone_numbers (user_id, msisdn, is_primary)
    values (p_user, v_code.msisdn,
      not exists (select 1 from public.user_phone_numbers where user_id = p_user and is_primary))
    returning * into v_phone;
  end if;
  return jsonb_build_object('status', 'verified', 'phone_id', v_phone.id, 'is_primary', v_phone.is_primary);
end;
$$;

revoke all on function public.start_phone_verification(uuid, text, text) from public, anon, authenticated;
revoke all on function public.check_phone_verification(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.start_phone_verification(uuid, text, text) to service_role;
grant execute on function public.check_phone_verification(uuid, uuid, text) to service_role;

create function public.set_primary_phone_number(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('phone-user:' || auth.uid()::text, 0));
  if not exists (select 1 from public.user_phone_numbers where id = p_id and user_id = auth.uid()) then
    raise exception 'phone_not_found' using errcode = 'P0002';
  end if;
  -- Two statements: the one-primary index is checked row by row.
  update public.user_phone_numbers set is_primary = false
   where user_id = auth.uid() and is_primary and id <> p_id;
  update public.user_phone_numbers set is_primary = true where id = p_id;
end;
$$;

-- Removing the primary number hands the role to the oldest one left.
create function public.remove_phone_number(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was_primary boolean;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended('phone-user:' || auth.uid()::text, 0));
  delete from public.user_phone_numbers where id = p_id and user_id = auth.uid()
    returning is_primary into v_was_primary;
  if v_was_primary is null then
    raise exception 'phone_not_found' using errcode = 'P0002';
  end if;
  if v_was_primary then
    update public.user_phone_numbers set is_primary = true
     where id = (select id from public.user_phone_numbers
                  where user_id = auth.uid() order by created_at, id limit 1);
  end if;
end;
$$;

revoke all on function public.set_primary_phone_number(uuid) from public, anon;
revoke all on function public.remove_phone_number(uuid) from public, anon;
grant execute on function public.set_primary_phone_number(uuid) to authenticated;
grant execute on function public.remove_phone_number(uuid) to authenticated;

-- ===========================================================================
-- The Space's main electricity meter: a saved payee of kind 'meter' (the meter
-- number is its account_reference), flagged as the one to offer first.
-- ===========================================================================
alter table public.trusted_recipients
  add column is_default boolean not null default false;

create unique index trusted_recipients_one_default_meter
  on public.trusted_recipients (workspace_id) where is_default and kind = 'meter';

-- Save a meter (or rename a saved one) and optionally make it the main one.
-- Invoker rights: the ordinary saved-payee row policies decide who may.
create function public.save_meter(
  p_workspace uuid, p_meter text, p_name text, p_make_default boolean
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
begin
  if p_meter !~ '^[0-9]{6,20}$' then
    raise exception 'invalid_meter' using errcode = '22023';
  end if;

  select id into v_id from public.trusted_recipients
   where workspace_id = p_workspace and kind = 'meter' and account_reference = p_meter;
  if v_id is null then
    insert into public.trusted_recipients (workspace_id, created_by, display_name, kind, account_reference)
    values (p_workspace, auth.uid(), coalesce(v_name, 'Meter ' || right(p_meter, 4)), 'meter', p_meter)
    returning id into v_id;
  elsif v_name is not null then
    update public.trusted_recipients set display_name = v_name where id = v_id;
  end if;

  -- The first meter of a Space is its main one.
  if p_make_default or not exists (
    select 1 from public.trusted_recipients
     where workspace_id = p_workspace and kind = 'meter' and is_default
  ) then
    update public.trusted_recipients set is_default = false
     where workspace_id = p_workspace and kind = 'meter' and is_default and id <> v_id;
    update public.trusted_recipients set is_default = true where id = v_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.save_meter(uuid, text, text, boolean) from public, anon;
grant execute on function public.save_meter(uuid, text, text, boolean) to authenticated;

-- ===========================================================================
-- MTN airtime and electricity codes, as supplied by the product owner. Not yet
-- verified against an official MTN publication (verified_at stays null).
-- ===========================================================================
update public.service_codes set
  ussd_template = '*182*2*1*1*1*{amount}#',
  accepts_parameters = true,
  version = version + 1,
  caution_text = 'The exact menu path can change. If the dialled sequence does not match what your phone shows, stop and use the MTN MoMo menu (*182#) instead, then report the code.'
where slug = 'mtn-airtime-self';

insert into public.service_codes (
  id, provider_id, slug, category, intent, display_name_en, description_en,
  ussd_template, accepts_parameters, supported_networks,
  official_source_label, review_due_at, state, caution_text
)
values
  (
    'c0000000-0000-4000-8000-00000000c010',
    'a0000000-0000-4000-8000-0000000000a1', 'mtn-airtime-other', 'airtime_data', 'buy_airtime_other',
    'MTN - buy airtime for someone else',
    'Buys MTN airtime for another number, paid with MTN Mobile Money. You confirm with your PIN on your own phone.',
    '*182*2*1*1*2*{amount}*{phone}#', true, array['mtn'],
    'Supplied by OneLedger - pending official verification', now() + interval '14 days', 'published',
    'Check the number before you confirm. If the dialled sequence does not match what your phone shows, stop and use the MTN MoMo menu (*182#) instead.'
  ),
  (
    'c0000000-0000-4000-8000-00000000c011',
    'a0000000-0000-4000-8000-0000000000a1', 'mtn-electricity', 'utilities', 'buy_electricity',
    'MTN - buy electricity',
    'Buys prepaid electricity for a meter number. You confirm with your PIN on your own phone.',
    '*720*1*{meter}*{amount}#', true, array['mtn'],
    'Supplied by OneLedger - pending official verification', now() + interval '14 days', 'published',
    'Check the meter number and the name your phone shows before you confirm.'
  )
on conflict (slug) do nothing;

insert into public.service_code_parameters (service_code_id, key, label_en, kind, required, position, format_regex, format_hint_en)
select c.id, v.key, v.label_en, v.kind, true, v.position, v.format_regex, v.format_hint_en
from (values
  ('mtn-airtime-self',  'amount', 'Amount (RWF)',     'amount',       0, '^[1-9][0-9]{1,6}$', 'Whole RWF amount, no decimals'),
  ('mtn-airtime-other', 'amount', 'Amount (RWF)',     'amount',       0, '^[1-9][0-9]{1,6}$', 'Whole RWF amount, no decimals'),
  ('mtn-airtime-other', 'phone',  'Receiver''s number', 'phone',      1, '^07[89][0-9]{7}$',  'An MTN number, e.g. 0781234567'),
  ('mtn-electricity',   'meter',  'Meter number',     'meter_number', 0, '^[0-9]{6,20}$',     'The number on your meter'),
  ('mtn-electricity',   'amount', 'Amount (RWF)',     'amount',       1, '^[1-9][0-9]{1,6}$', 'Whole RWF amount, no decimals')
) as v(slug, key, label_en, kind, position, format_regex, format_hint_en)
join public.service_codes c on c.slug = v.slug
on conflict (service_code_id, key) do nothing;

delete from public.service_code_steps
 where service_code_id in (select id from public.service_codes
                            where slug in ('mtn-airtime-self', 'mtn-airtime-other', 'mtn-electricity'));
insert into public.service_code_steps (service_code_id, position, instruction_en)
select c.id, v.position, v.instruction_en
from (values
  ('mtn-airtime-self',  0, 'On the phone with your MTN SIM, dial the code with your amount, then press call.'),
  ('mtn-airtime-self',  1, 'Confirm with your MoMo PIN on your phone. OneLedger never asks for it.'),
  ('mtn-airtime-other', 0, 'Dial the code with the amount and the receiver''s number, then press call.'),
  ('mtn-airtime-other', 1, 'Check the number your phone shows, then confirm with your MoMo PIN.'),
  ('mtn-electricity',   0, 'Dial the code with your meter number and amount, then press call.'),
  ('mtn-electricity',   1, 'Check the meter details your phone shows, then confirm with your MoMo PIN.')
) as v(slug, position, instruction_en)
join public.service_codes c on c.slug = v.slug;

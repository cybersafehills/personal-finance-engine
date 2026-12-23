-- USSD codes in the platform console.
--
-- service_codes is already the live catalogue: the website and the phone app
-- read published rows under RLS, so a code published here reaches people
-- without an app update. What was missing is a place in the console to add
-- them. This adds:
--   * three console permissions and the console_ussd_* RPCs (console_assert:
--     active staff, two-step sign-in, permission)
--   * one shared write path. The admin_* RPCs keep their signature and guards,
--     and both routes go through service_code_write / service_code_change_state,
--     so history and the directory audit trail cannot diverge
--   * service_code_assert_publishable: what a code must satisfy before phones
--     get it, on either route
--
-- No table changes. The category, field-kind and network lists are deliberately
-- NOT widened: phones already installed only know today's values.

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_ussd_codes'),
  ('platform_owner', 'manage_ussd_codes'),
  ('platform_owner', 'publish_ussd_codes'),
  ('platform_admin', 'view_ussd_codes'),
  ('platform_admin', 'manage_ussd_codes'),
  ('support_agent', 'view_ussd_codes')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- What a live code must satisfy (internal)
-- ---------------------------------------------------------------------------
create function public.service_code_assert_publishable(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.service_codes%rowtype;
  v_placeholders text[];
  v_fields text[];
begin
  select * into c from public.service_codes where id = p_id;

  -- *182*1*1*{phone}*{amount}#  -  digits and {fields} between single stars.
  if c.ussd_template !~ '^\*[0-9]{1,6}(\*([0-9]+|\{[a-z][a-z0-9_]{0,30}\}))*#$' then
    raise exception 'invalid_code_format: %', c.slug using errcode = '22023';
  end if;
  -- Handset codes that forward calls, bar them or change a network password.
  if c.ussd_template ~ '^\*(002|004|03|21|33|61|62|67)[*#]' then
    raise exception 'blocked_code: %', c.slug using errcode = '22023';
  end if;
  -- A phone or account number written into the code would send everyone's money to one person.
  if c.ussd_template ~ '[0-9]{9}' then
    raise exception 'number_in_code: %', c.slug using errcode = '22023';
  end if;

  v_placeholders := array(select distinct m[1] collate "C" from regexp_matches(c.ussd_template, '\{([a-z0-9_]+)\}', 'g') m order by 1);
  v_fields := array(select key collate "C" from public.service_code_parameters where service_code_id = p_id order by 1);
  if v_placeholders <> v_fields then
    raise exception 'fields_mismatch: %', c.slug using errcode = '22023';
  end if;
  -- ADR 0001: OneLedger never asks for a PIN or password.
  if exists (select 1 from public.service_code_parameters
              where service_code_id = p_id
                and (replace(key, '_', ' ') || ' ' || label_en) ~* '\m(pin|otp|password|passcode|cvv|secret)\M') then
    raise exception 'secret_field: %', c.slug using errcode = '22023';
  end if;

  -- The app picks these by purpose and network (and by the
  -- company being paid, where there are several) and
  -- expects one answer. A second live code would make it a coin toss which one
  -- customers are given.
  if c.intent in ('send_money', 'merchant_payment', 'buy_electricity') or c.intent like 'pay\_%' then
    if cardinality(c.supported_networks) = 0 then
      raise exception 'network_required: %', c.slug using errcode = '22023';
    end if;
    -- The one place the customer's saved meter or account number goes.
    if c.intent not in ('send_money', 'merchant_payment')
       and (select count(*) from public.service_code_parameters
             where service_code_id = p_id and kind in ('meter_number', 'billing_id', 'account_reference')) <> 1 then
      raise exception 'bill_number_required: %', c.slug using errcode = '22023';
    end if;
    -- The app fills in the saved number and an amount, and skips a bill code
    -- that needs anything else or uses a field twice.
    if c.intent not in ('send_money', 'merchant_payment')
       and (exists (select 1 from public.service_code_parameters
                     where service_code_id = p_id and kind not in ('meter_number', 'billing_id', 'account_reference', 'amount'))
            or (select count(*) from public.service_code_parameters where service_code_id = p_id and kind = 'amount') > 1
            or (select count(*) from regexp_matches(c.ussd_template, '\{[a-z0-9_]+\}', 'g')) > cardinality(v_placeholders)) then
      raise exception 'bill_fields_only: %', c.slug using errcode = '22023';
    end if;
    -- Filed under a mobile network, a TV code does not say whose TV it pays.
    if c.intent = 'pay_tv' and exists (select 1 from public.service_providers where id = c.provider_id and kind = 'mno') then
      raise exception 'biller_required: %', c.slug using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtext('service_codes.payment_code'));
    if exists (select 1 from public.service_codes o
                where o.id <> p_id and o.state = 'published' and o.intent = c.intent
                  and (c.intent in ('send_money', 'merchant_payment', 'buy_electricity', 'pay_water') or o.provider_id = c.provider_id)
                  and o.supported_networks && c.supported_networks) then
      raise exception 'payment_code_exists: %', c.slug using errcode = '22023';
    end if;
  end if;
end;
$$;
revoke all on function public.service_code_assert_publishable(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The shared write path (internal). The body is admin_upsert_service_code from
-- 20260909000000 without its guard, plus: whether a code takes details follows
-- from the code itself, networks can be cleared, and live codes are re-checked.
-- ---------------------------------------------------------------------------
create function public.service_code_write(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_is_insert boolean;
  v_before jsonb;
  v_new_version integer;
  v_param jsonb;
  v_step jsonb;
  v_step_pos integer := 0;
begin
  v_id := nullif(payload->>'id', '')::uuid;
  v_is_insert := v_id is null;

  if v_is_insert then
    insert into public.service_codes (
      provider_id, slug, category, intent,
      display_name_en, display_name_rw, description_en, description_rw,
      ussd_template, accepts_parameters, supported_networks,
      official_source_url, official_source_label,
      verified_at, verified_by, review_due_at,
      risk_text, caution_text, replacement_code_id,
      created_by
    ) values (
      (payload->>'provider_id')::uuid,
      payload->>'slug',
      payload->>'category',
      nullif(payload->>'intent', ''),
      payload->>'display_name_en',
      nullif(payload->>'display_name_rw', ''),
      nullif(payload->>'description_en', ''),
      nullif(payload->>'description_rw', ''),
      payload->>'ussd_template',
      coalesce(position('{' in payload->>'ussd_template') > 0, false),
      coalesce(
        (select array_agg(value::text) from jsonb_array_elements_text(payload->'supported_networks')),
        '{}'::text[]
      ),
      nullif(payload->>'official_source_url', ''),
      nullif(payload->>'official_source_label', ''),
      case when (payload->>'verified')::boolean then now() end,
      case when (payload->>'verified')::boolean then auth.uid() end,
      nullif(payload->>'review_due_at', '')::timestamptz,
      nullif(payload->>'risk_text', ''),
      nullif(payload->>'caution_text', ''),
      nullif(payload->>'replacement_code_id', '')::uuid,
      auth.uid()
    )
    returning id into v_id;
    v_before := null;
    v_new_version := 1;
  else
    select to_jsonb(sc.*) into v_before from public.service_codes sc where id = v_id for update;
    if v_before is null then
      raise exception 'not_found: service_code %', v_id using errcode = 'no_data_found';
    end if;

    update public.service_codes set
      provider_id = coalesce((payload->>'provider_id')::uuid, provider_id),
      category = coalesce(payload->>'category', category),
      intent = case when payload ? 'intent' then nullif(payload->>'intent', '') else intent end,
      display_name_en = coalesce(payload->>'display_name_en', display_name_en),
      display_name_rw = case when payload ? 'display_name_rw' then nullif(payload->>'display_name_rw', '') else display_name_rw end,
      description_en = case when payload ? 'description_en' then nullif(payload->>'description_en', '') else description_en end,
      description_rw = case when payload ? 'description_rw' then nullif(payload->>'description_rw', '') else description_rw end,
      ussd_template = coalesce(payload->>'ussd_template', ussd_template),
      accepts_parameters = position('{' in coalesce(payload->>'ussd_template', ussd_template)) > 0,
      supported_networks = case when jsonb_typeof(payload->'supported_networks') = 'array'
        then array(select value from jsonb_array_elements_text(payload->'supported_networks'))
        else supported_networks end,
      official_source_url = case when payload ? 'official_source_url' then nullif(payload->>'official_source_url', '') else official_source_url end,
      official_source_label = case when payload ? 'official_source_label' then nullif(payload->>'official_source_label', '') else official_source_label end,
      verified_at = case
        when (payload->>'verified')::boolean is true then now()
        when (payload->>'verified')::boolean is false then null
        else verified_at end,
      verified_by = case
        when (payload->>'verified')::boolean is true then auth.uid()
        when (payload->>'verified')::boolean is false then null
        else verified_by end,
      review_due_at = case when payload ? 'review_due_at' then nullif(payload->>'review_due_at', '')::timestamptz else review_due_at end,
      risk_text = case when payload ? 'risk_text' then nullif(payload->>'risk_text', '') else risk_text end,
      caution_text = case when payload ? 'caution_text' then nullif(payload->>'caution_text', '') else caution_text end,
      replacement_code_id = case when payload ? 'replacement_code_id' then nullif(payload->>'replacement_code_id', '')::uuid else replacement_code_id end,
      version = version + 1
    where id = v_id
    returning version into v_new_version;
  end if;

  if payload ? 'parameters' then
    delete from public.service_code_parameters where service_code_id = v_id;
    for v_param in select * from jsonb_array_elements(payload->'parameters')
    loop
      insert into public.service_code_parameters (
        service_code_id, key, label_en, label_rw, kind, required, position,
        format_regex, format_hint_en, format_hint_rw, min_length, max_length
      ) values (
        v_id,
        v_param->>'key',
        v_param->>'label_en',
        nullif(v_param->>'label_rw', ''),
        v_param->>'kind',
        coalesce((v_param->>'required')::boolean, true),
        coalesce((v_param->>'position')::integer, 0),
        nullif(v_param->>'format_regex', ''),
        nullif(v_param->>'format_hint_en', ''),
        nullif(v_param->>'format_hint_rw', ''),
        nullif(v_param->>'min_length', '')::integer,
        nullif(v_param->>'max_length', '')::integer
      );
    end loop;
  end if;

  if payload ? 'steps' then
    delete from public.service_code_steps where service_code_id = v_id;
    for v_step in select * from jsonb_array_elements(payload->'steps')
    loop
      insert into public.service_code_steps (service_code_id, position, instruction_en, instruction_rw)
      values (
        v_id,
        coalesce((v_step->>'position')::integer, v_step_pos),
        v_step->>'instruction_en',
        nullif(v_step->>'instruction_rw', '')
      );
      v_step_pos := v_step_pos + 1;
    end loop;
  end if;

  -- A change to a live code reaches phones at once, so it must pass the same checks as publishing.
  if (select state from public.service_codes where id = v_id) = 'published' then
    perform public.service_code_assert_publishable(v_id);
  end if;

  insert into public.service_code_versions (service_code_id, version, snapshot, change_reason, changed_by)
  values (
    v_id,
    v_new_version,
    jsonb_build_object(
      'code', (select to_jsonb(sc.*) from public.service_codes sc where id = v_id),
      'parameters', coalesce((select jsonb_agg(to_jsonb(p.*) order by p.position) from public.service_code_parameters p where p.service_code_id = v_id), '[]'::jsonb),
      'steps', coalesce((select jsonb_agg(to_jsonb(s.*) order by s.position) from public.service_code_steps s where s.service_code_id = v_id), '[]'::jsonb)
    ),
    nullif(payload->>'change_reason', ''),
    auth.uid()
  );

  insert into public.service_directory_audit_events (actor_user_id, action, service_code_id, before_state, after_state, reason)
  values (
    auth.uid(),
    case when v_is_insert then 'service_code.create' else 'service_code.update' end,
    v_id,
    v_before,
    (select to_jsonb(sc.*) from public.service_codes sc where id = v_id),
    nullif(payload->>'change_reason', '')
  );

  return v_id;
end;
$$;

revoke all on function public.service_code_write(jsonb) from public, anon, authenticated;

create or replace function public.admin_upsert_service_code(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_perm text := case when nullif(payload->>'id', '') is null then 'directory.create' else 'directory.edit_draft' end;
begin
  if not public.has_directory_permission(v_perm) then
    raise exception 'not_authorized: % required', v_perm using errcode = 'insufficient_privilege';
  end if;
  return public.service_code_write(payload);
end;
$$;

create function public.service_code_change_state(p_id uuid, p_state text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current text;
  v_before jsonb;
begin
  select state, to_jsonb(sc.*) into v_current, v_before
  from public.service_codes sc where id = p_id
  for update;
  if v_current is null then
    raise exception 'not_found: service_code %', p_id using errcode = 'no_data_found';
  end if;
  if not public.directory_transition_allowed(v_current, p_state) then
    raise exception 'invalid_transition: % -> %', v_current, p_state using errcode = 'check_violation';
  end if;
  if p_state = 'published' then
    perform public.service_code_assert_publishable(p_id);
  end if;

  update public.service_codes set state = p_state, version = version + 1 where id = p_id;

  insert into public.service_code_versions (service_code_id, version, snapshot, change_reason, changed_by)
  select p_id, sc.version,
         jsonb_build_object('code', to_jsonb(sc.*), 'transition', jsonb_build_object('from', v_current, 'to', p_state)),
         coalesce(p_reason, format('state %s -> %s', v_current, p_state)), auth.uid()
  from public.service_codes sc where sc.id = p_id;

  insert into public.service_directory_audit_events (actor_user_id, action, service_code_id, before_state, after_state, reason)
  values (auth.uid(), 'service_code.state_change', p_id, v_before,
          (select to_jsonb(sc.*) from public.service_codes sc where id = p_id),
          coalesce(p_reason, format('state %s -> %s', v_current, p_state)));
end;
$$;
revoke all on function public.service_code_change_state(uuid, text, text) from public, anon, authenticated;

create or replace function public.admin_set_service_code_state(p_id uuid, p_state text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current text;
  v_perm text;
begin
  select state into v_current from public.service_codes where id = p_id for update;
  if v_current is null then
    raise exception 'not_found: service_code %', p_id using errcode = 'no_data_found';
  end if;
  if not public.directory_transition_allowed(v_current, p_state) then
    raise exception 'invalid_transition: % -> %', v_current, p_state using errcode = 'check_violation';
  end if;
  v_perm := public.directory_transition_permission(v_current, p_state);
  if not public.has_directory_permission(v_perm) then
    raise exception 'not_authorized: % required', v_perm using errcode = 'insufficient_privilege';
  end if;
  if p_state = 'published' and not public.has_directory_permission('directory.publish') then
    raise exception 'not_authorized: directory.publish required' using errcode = 'insufficient_privilege';
  end if;
  perform public.service_code_change_state(p_id, p_state, p_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- Console: reading
-- ---------------------------------------------------------------------------
create function public.console_ussd_directory()
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  perform public.console_assert('view_ussd_codes');
  return jsonb_build_object(
    'providers', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'slug', p.slug, 'name', p.display_name, 'kind', p.kind,
               'networks', p.networks, 'status', p.status,
               'live', (select count(*) from public.service_codes c where c.provider_id = p.id and c.state = 'published'),
               'total', (select count(*) from public.service_codes c where c.provider_id = p.id and c.state <> 'archived'))
             order by lower(p.display_name), p.slug)
      from public.service_providers p), '[]'::jsonb),
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.display_name_en, 'code', c.ussd_template,
               'category', c.category, 'intent', c.intent, 'networks', c.supported_networks, 'state', c.state,
               'provider', p.slug, 'provider_name', p.display_name, 'verified_at', c.verified_at,
               'review_due_at', c.review_due_at, 'updated_at', c.updated_at,
               'open_reports', (select count(*) from public.service_code_reports r
                                 where r.service_code_id = c.id and r.status in ('open', 'reviewing')))
             order by lower(c.display_name_en), c.slug)
      from public.service_codes c join public.service_providers p on p.id = c.provider_id), '[]'::jsonb));
end;
$$;

create function public.console_ussd_code(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_result jsonb;
begin
  perform public.console_assert('view_ussd_codes');
  select to_jsonb(c.*) || jsonb_build_object(
    'provider', p.slug, 'provider_name', p.display_name,
    'parameters', coalesce((select jsonb_agg(to_jsonb(x.*) - 'id' - 'service_code_id' - 'created_at' order by x.position)
                              from public.service_code_parameters x where x.service_code_id = c.id), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('instruction_en', s.instruction_en, 'instruction_rw', s.instruction_rw) order by s.position)
                         from public.service_code_steps s where s.service_code_id = c.id), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('type', r.report_type, 'details', r.details, 'created_at', r.created_at) order by r.created_at desc)
                           from public.service_code_reports r where r.service_code_id = c.id and r.status in ('open', 'reviewing')), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('version', v.version, 'code', v.snapshot->'code'->>'ussd_template',
                                            'state', v.snapshot->'code'->>'state', 'reason', v.change_reason, 'at', v.created_at) order by v.version desc)
                           from (select * from public.service_code_versions where service_code_id = c.id order by version desc limit 20) v), '[]'::jsonb))
  into v_result
  from public.service_codes c join public.service_providers p on p.id = c.provider_id
  where c.id = p_id;
  if v_result is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Console: providers
-- ---------------------------------------------------------------------------
create function public.console_ussd_provider_save(p_id uuid, p_slug text, p_name text, p_kind text, p_networks text[], p_active boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_id uuid := p_id;
begin
  -- Renaming or hiding a provider changes what phones show straight away.
  v_role := public.console_assert(case when p_id is null then 'manage_ussd_codes' else 'publish_ussd_codes' end);
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then
    raise exception 'missing_field' using errcode = '22023';
  end if;
  if v_id is null then
    if coalesce(p_slug, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) > 60 then
      raise exception 'invalid_reference_name' using errcode = '22023';
    end if;
    if exists (select 1 from public.service_providers where slug = p_slug or lower(display_name) = lower(btrim(p_name))) then
      raise exception 'provider_exists' using errcode = '22023';
    end if;
    insert into public.service_providers (slug, display_name, kind, networks)
    values (p_slug, btrim(p_name), p_kind, coalesce(p_networks, '{}'::text[]))
    returning id into v_id;
  else
    update public.service_providers
       set display_name = btrim(p_name), kind = p_kind, networks = coalesce(p_networks, '{}'::text[]),
           status = case when p_active then 'active' else 'inactive' end
     where id = v_id;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  end if;
  perform public.console_audit_internal(v_role, case when p_id is null then 'ussd.provider_added' else 'ussd.provider_changed' end,
    'service_provider', v_id::text, 'success', jsonb_build_object('active', p_active));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Console: codes
-- ---------------------------------------------------------------------------
-- One code, new or changed. p_confirmed means staff checked it against the
-- provider; a live code cannot be changed without that and publish permission.
create function public.console_ussd_write(p_payload jsonb, p_confirmed boolean, p_can_publish boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_payload jsonb := p_payload - 'verified' - 'expected_version';
  c public.service_codes%rowtype;
begin
  if v_id is null then
    if coalesce(btrim(p_payload->>'display_name_en'), '') = '' or coalesce(p_payload->>'ussd_template', '') = ''
       or nullif(p_payload->>'provider_id', '') is null or coalesce(p_payload->>'category', '') = '' then
      raise exception 'missing_field' using errcode = '22023';
    end if;
    if coalesce(p_payload->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_payload->>'slug') > 80 then
      raise exception 'invalid_reference_name' using errcode = '22023';
    end if;
    if exists (select 1 from public.service_codes where slug = p_payload->>'slug') then
      raise exception 'code_exists' using errcode = '22023';
    end if;
  else
    select * into c from public.service_codes where id = v_id for update;
    if c.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if p_payload ? 'expected_version' and (p_payload->>'expected_version')::integer <> c.version then
      raise exception 'changed_elsewhere' using errcode = '22023';
    end if;
    if c.state = 'archived' then raise exception 'code_removed' using errcode = '22023'; end if;
    if c.state = 'published' and not p_can_publish then
      raise exception 'live_code_locked' using errcode = '22023';
    end if;
    if c.state = 'published' and not coalesce(p_confirmed, false) then
      raise exception 'check_required' using errcode = '22023';
    end if;
  end if;
  return public.service_code_write(v_payload || jsonb_build_object('verified', coalesce(p_confirmed, false)));
end;
$$;
revoke all on function public.console_ussd_write(jsonb, boolean, boolean) from public, anon, authenticated;

create function public.console_ussd_can_publish(p_role text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.console_role_permissions where role = p_role and permission = 'publish_ussd_codes');
$$;
revoke all on function public.console_ussd_can_publish(text) from public, anon, authenticated;

create function public.console_ussd_code_save(p_payload jsonb, p_confirmed boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('manage_ussd_codes');
  v_id uuid;
begin
  v_id := public.console_ussd_write(p_payload, p_confirmed, public.console_ussd_can_publish(v_role));
  perform public.console_audit_internal(v_role, 'ussd.code_saved', 'service_code', v_id::text, 'success',
    jsonb_build_object('new', nullif(p_payload->>'id', '') is null, 'checked', coalesce(p_confirmed, false)));
  return v_id;
end;
$$;

-- publish: a code staff have checked goes to phones. pause: hidden until
-- published again. remove: gone for good. All or nothing for the whole list.
create function public.console_ussd_apply(p_id uuid, p_action text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.service_codes%rowtype;
begin
  select * into c from public.service_codes where id = p_id for update;
  if c.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_action = 'publish' then
    -- These wait for the carrier's confirmation and are released together with
    -- the airtime code by set_phone_utility_release (20270401000003).
    if c.state = 'temporarily_unavailable' and c.slug in ('mtn-airtime-other', 'mtn-electricity') then
      raise exception 'held_code: %', c.slug using errcode = '22023';
    end if;
    update public.service_codes set verified_at = now(), verified_by = auth.uid() where id = p_id;
    if c.state = 'draft' then
      perform public.service_code_change_state(p_id, 'pending_review', p_reason);
    end if;
    perform public.service_code_change_state(p_id, 'published', p_reason);
  elsif p_action = 'pause' then
    perform public.service_code_change_state(p_id, 'temporarily_unavailable', p_reason);
  elsif p_action = 'remove' then
    perform public.service_code_change_state(p_id, 'archived', p_reason);
  else
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.console_ussd_apply(uuid, text, text) from public, anon, authenticated;

create function public.console_ussd_codes_action(p_ids uuid[], p_action text, p_confirmed boolean default false, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('publish_ussd_codes');
  v_id uuid;
  v_count integer := 0;
begin
  if p_action = 'publish' and not coalesce(p_confirmed, false) then
    raise exception 'check_required' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 500 then
    raise exception 'nothing_selected' using errcode = '22023';
  end if;
  for v_id in select distinct x from unnest(p_ids) x order by 1 loop
    perform public.console_ussd_apply(v_id, p_action, nullif(btrim(p_reason), ''));
    perform public.console_audit_internal(v_role, 'ussd.code_' || p_action, 'service_code', v_id::text);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Many codes at once, matched by reference (slug): new ones are added, known
-- ones changed. A provider that does not exist is added when its type is
-- given. Any bad row refuses the whole list and names the row.
create function public.console_ussd_import(p_rows jsonb, p_publish boolean default false, p_confirmed boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('manage_ussd_codes');
  v_can_publish boolean := public.console_ussd_can_publish(v_role);
  v_row jsonb;
  v_n integer := 0;
  v_added integer := 0;
  v_changed integer := 0;
  v_id uuid;
  v_provider uuid;
begin
  if p_publish then perform public.console_assert('publish_ussd_codes'); end if;
  if p_publish and not coalesce(p_confirmed, false) then
    raise exception 'check_required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'import_size' using errcode = '22023';
  end if;
  if (select count(distinct x->>'slug') from jsonb_array_elements(p_rows) x) <> jsonb_array_length(p_rows) then
    raise exception 'duplicate_rows' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_n := v_n + 1;
    begin
      select id into v_provider from public.service_providers
       where slug = v_row->>'provider' or lower(display_name) = lower(btrim(v_row->>'provider'))
       order by (slug = v_row->>'provider') desc limit 1;
      if v_provider is null then
        if coalesce(v_row->>'provider_kind', '') = '' then
          raise exception 'unknown_provider' using errcode = '22023';
        end if;
        v_provider := public.console_ussd_provider_save(null, v_row->>'provider_slug', v_row->>'provider', v_row->>'provider_kind',
          array(select value from jsonb_array_elements_text(coalesce(v_row->'supported_networks', '[]'::jsonb))));
      end if;
      select id into v_id from public.service_codes where slug = v_row->>'slug';
      if v_id is null then v_added := v_added + 1; else v_changed := v_changed + 1; end if;
      v_id := public.console_ussd_write(
        (v_row - 'provider' - 'provider_slug' - 'provider_kind' - 'id')
          || jsonb_build_object('id', v_id, 'provider_id', v_provider, 'change_reason', 'Bulk import'),
        p_publish and p_confirmed, v_can_publish and p_publish);
      if p_publish and (select state from public.service_codes where id = v_id) <> 'published' then
        perform public.console_ussd_apply(v_id, 'publish', 'Bulk import');
      end if;
    exception when others then
      raise exception 'row %: %', v_n, sqlerrm using errcode = '22023';
    end;
  end loop;

  perform public.console_audit_internal(v_role, 'ussd.codes_imported', 'service_code', null, 'success',
    jsonb_build_object('added', v_added, 'changed', v_changed, 'published', p_publish));
  return jsonb_build_object('added', v_added, 'changed', v_changed);
end;
$$;

revoke all on function public.console_ussd_directory() from public, anon;
revoke all on function public.console_ussd_code(uuid) from public, anon;
revoke all on function public.console_ussd_provider_save(uuid, text, text, text, text[], boolean) from public, anon;
revoke all on function public.console_ussd_code_save(jsonb, boolean) from public, anon;
revoke all on function public.console_ussd_codes_action(uuid[], text, boolean, text) from public, anon;
revoke all on function public.console_ussd_import(jsonb, boolean, boolean) from public, anon;
grant execute on function public.console_ussd_directory() to authenticated;
grant execute on function public.console_ussd_code(uuid) to authenticated;
grant execute on function public.console_ussd_provider_save(uuid, text, text, text, text[], boolean) to authenticated;
grant execute on function public.console_ussd_code_save(jsonb, boolean) to authenticated;
grant execute on function public.console_ussd_codes_action(uuid[], text, boolean, text) to authenticated;
grant execute on function public.console_ussd_import(jsonb, boolean, boolean) to authenticated;

-- Hiding a provider hides its codes for every reader, not only those that also
-- read the provider.
drop policy service_codes_select on public.service_codes;
create policy service_codes_select on public.service_codes
  for select to authenticated
  using (
    public.is_platform_admin()
    or (
      state = 'published'
      and effective_from <= now()
      and (effective_to is null or effective_to > now())
      and exists (select 1 from public.service_providers p where p.id = provider_id and p.status = 'active')
    )
  );

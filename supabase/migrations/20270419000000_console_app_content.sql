-- App content in the platform console.
--
-- The government services, the codes the app builds itself (Irembo bills, eKash,
-- balance) and the suggested amounts were written into the phone app, so a new
-- fee meant a new app version. They now live here: staff change them on a form
-- and publish, and phones read app_content() when they open.
--
-- The app keeps its own copy for a first start without internet, and checks
-- every value it receives again before it uses it.

create table public.app_services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(slug) <= 60),
  group_id text not null,
  provider text not null check (char_length(provider) between 2 and 80),
  fee integer check (fee between 1 and 100000000),
  url text not null check (char_length(url) <= 500),
  menu_code text,
  name_en text not null check (char_length(name_en) between 2 and 80),
  name_fr text check (char_length(name_fr) <= 80),
  name_rw text check (char_length(name_rw) <= 80),
  hint_en text not null check (char_length(hint_en) between 2 and 400),
  hint_fr text check (char_length(hint_fr) <= 400),
  hint_rw text check (char_length(hint_rw) <= 400),
  position integer not null default 0,
  state text not null default 'draft' check (state in ('draft', 'published', 'paused', 'removed')),
  version integer not null default 1,
  checked_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger app_services_updated_at before update on public.app_services
  for each row execute function public.set_updated_at();

-- One row: the values and categories the app uses, published together.
create table public.app_settings (
  id boolean primary key default true check (id),
  content jsonb not null,
  version integer not null default 1,
  checked_on date,
  updated_at timestamptz not null default now()
);
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

-- Every saved version. service_id is null for the settings.
create table public.app_content_versions (
  id bigint generated always as identity primary key,
  service_id uuid references public.app_services (id),
  version integer not null,
  snapshot jsonb not null,
  reason text,
  changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index app_content_versions_service_idx on public.app_content_versions (service_id, version desc);
create index app_content_versions_changed_by_idx on public.app_content_versions (changed_by);

-- Read and written only through the functions below.
alter table public.app_services enable row level security;
alter table public.app_settings enable row level security;
alter table public.app_content_versions enable row level security;
revoke all on public.app_services, public.app_settings, public.app_content_versions from public, anon, authenticated;
select public.enforce_session_assurance_on('public.app_services');
select public.enforce_session_assurance_on('public.app_settings');
select public.enforce_session_assurance_on('public.app_content_versions');

insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_app_content'),
  ('platform_owner', 'manage_app_content'),
  ('platform_owner', 'publish_app_content'),
  ('platform_admin', 'view_app_content'),
  ('platform_admin', 'manage_app_content'),
  ('support_agent', 'view_app_content')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- What may reach a phone (internal)
-- ---------------------------------------------------------------------------
-- A code phones may dial: numbers of up to six digits, so no phone or account
-- number fits, plus exactly the named {fields}, each once. Never one that
-- forwards or bars calls.
create function public.app_code_ok(p_code text, p_fields text[] default '{}')
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_code ~ '^\*[0-9]{1,6}(\*([0-9]{1,6}|\{[a-z]+\}))*#$'
    and p_code !~ '^\*(002|004|03|21|33|61|62|67)[*#]'
    and array(select m[1] collate "C" from regexp_matches(p_code, '\{([a-z]+)\}', 'g') m order by 1)
      = array(select f collate "C" from unnest(p_fields) f order by 1), false);
$$;
revoke all on function public.app_code_ok(text, text[]) from public, anon, authenticated;

create function public.app_service_assert_publishable(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.app_services%rowtype;
begin
  select * into s from public.app_services where id = p_id;
  if coalesce(btrim(s.name_fr), '') = '' or coalesce(btrim(s.hint_fr), '') = '' then
    raise exception 'content_missing' using errcode = '22023';
  end if;
  -- A plain https address: no user name, port or spaces that could disguise where it goes.
  if s.url !~* '^https://([a-z0-9-]+\.)+[a-z]{2,}([/?][^\s"<>\\]*)?$' then
    raise exception 'content_bad_link' using errcode = '22023';
  end if;
  if s.menu_code is not null and not public.app_code_ok(s.menu_code) then
    raise exception 'content_bad_code' using errcode = '22023';
  end if;
  if not exists (select 1 from public.app_settings a, jsonb_array_elements(a.content->'groups') g where g->>'id' = s.group_id) then
    raise exception 'content_bad_category' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.app_service_assert_publishable(uuid) from public, anon, authenticated;

create function public.app_settings_assert(p jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'content_bad_setting: content' using errcode = '22023';
  end if;
  foreach v_key in array array['irembo_bill_mtn', 'irembo_bill_airtel'] loop
    if not public.app_code_ok(p->>v_key, '{bill}') then raise exception 'content_bad_setting: %', v_key using errcode = '22023'; end if;
  end loop;
  if not public.app_code_ok(p->>'ekash_code', '{receiver,amount}') then
    raise exception 'content_bad_setting: ekash_code' using errcode = '22023';
  end if;
  if not public.app_code_ok(p->>'airtel_menu') then
    raise exception 'content_bad_setting: airtel_menu' using errcode = '22023';
  end if;
  -- Empty: the app then shows no "check my balance" button for that network.
  foreach v_key in array array['balance_mtn', 'balance_airtel'] loop
    if coalesce(p->>v_key, '') <> '' and not public.app_code_ok(p->>v_key) then
      raise exception 'content_bad_setting: %', v_key using errcode = '22023';
    end if;
  end loop;
  if coalesce(p->>'ekash_limit', '') !~ '^[1-9][0-9]{2,8}$' then
    raise exception 'content_bad_setting: ekash_limit' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'bill_starts') is distinct from 'array' or jsonb_array_length(p->'bill_starts') not between 1 and 6
     or exists (select 1 from jsonb_array_elements_text(p->'bill_starts') x where x !~ '^[0-9]{1,4}$') then
    raise exception 'content_bad_setting: bill_starts' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'amounts') is distinct from 'array' or jsonb_array_length(p->'amounts') not between 2 and 10
     or exists (select 1 from jsonb_array_elements_text(p->'amounts') x where x !~ '^[1-9][0-9]{1,6}$')
     or (select count(distinct x) from jsonb_array_elements_text(p->'amounts') x) <> jsonb_array_length(p->'amounts') then
    raise exception 'content_bad_setting: amounts' using errcode = '22023';
  end if;
  if jsonb_typeof(p->'groups') is distinct from 'array' or jsonb_array_length(p->'groups') not between 1 and 30
     or exists (select 1 from jsonb_array_elements(p->'groups') g
                 where coalesce(g->>'id', '') !~ '^[a-z0-9]+(_[a-z0-9]+)*$' or char_length(g->>'id') > 40
                    or char_length(btrim(coalesce(g->>'en', ''))) not between 2 and 60
                    or char_length(btrim(coalesce(g->>'fr', ''))) not between 2 and 60
                    or char_length(coalesce(g->>'rw', '')) > 60)
     or (select count(distinct g->>'id') from jsonb_array_elements(p->'groups') g) <> jsonb_array_length(p->'groups') then
    raise exception 'content_bad_setting: groups' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.app_settings_assert(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What phones read
-- ---------------------------------------------------------------------------
-- The stamp is a fingerprint of the content: a phone that sends the one it has
-- gets a few bytes back when nothing changed.
create function public.app_content(p_stamp text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v jsonb;
  v_stamp text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select jsonb_build_object(
    'settings', (select content from public.app_settings),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.slug, 'group', s.group_id, 'by', s.provider, 'fee', s.fee, 'url', s.url, 'menu', s.menu_code,
               'name', jsonb_build_object('en', s.name_en, 'fr', s.name_fr, 'rw', s.name_rw),
               'hint', jsonb_build_object('en', s.hint_en, 'fr', s.hint_fr, 'rw', s.hint_rw),
               'checked_on', s.checked_on) order by s.position, s.slug collate "C")
      from public.app_services s where s.state = 'published'), '[]'::jsonb))
  into v;
  v_stamp := md5(v::text);
  if p_stamp = v_stamp then return jsonb_build_object('stamp', v_stamp, 'unchanged', true); end if;
  return v || jsonb_build_object('stamp', v_stamp);
end;
$$;

-- ---------------------------------------------------------------------------
-- Console
-- ---------------------------------------------------------------------------
-- Everything staff see. History is for one service, or the settings when p_id is null.
create function public.console_app_content(p_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  perform public.console_assert('view_app_content');
  return jsonb_build_object(
    'services', coalesce((select jsonb_agg(to_jsonb(s.*) order by s.position, s.slug collate "C") from public.app_services s), '[]'::jsonb),
    'settings', (select to_jsonb(a.*) - 'id' from public.app_settings a),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('version', h.version, 'state', h.snapshot->>'state', 'fee', h.snapshot->'fee',
               'code', h.snapshot->>'menu_code', 'reason', h.reason, 'at', h.created_at) order by h.version desc)
      from (select * from public.app_content_versions v where v.service_id is not distinct from p_id order by v.version desc limit 20) h), '[]'::jsonb));
end;
$$;

create function public.app_content_can_publish(p_role text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.console_role_permissions where role = p_role and permission = 'publish_app_content');
$$;
revoke all on function public.app_content_can_publish(text) from public, anon, authenticated;

create function public.app_service_keep_version(p_id uuid, p_reason text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.app_content_versions (service_id, version, snapshot, reason, changed_by)
  select s.id, s.version, to_jsonb(s.*), nullif(btrim(p_reason), ''), auth.uid() from public.app_services s where s.id = p_id;
$$;
revoke all on function public.app_service_keep_version(uuid, text) from public, anon, authenticated;

-- The whole form, new or changed. Saving a live service, or publishing one,
-- reaches phones at once: it needs publish permission, p_checked (staff compared
-- it with the official source) and passes every check above.
create function public.console_app_service_save(p_payload jsonb, p_publish boolean default false, p_checked boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('manage_app_content');
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_new boolean := v_id is null;
  s public.app_services%rowtype;
  v_base text;
  v_slug text;
  n integer := 1;
begin
  if p_publish then perform public.console_assert('publish_app_content'); end if;
  if char_length(btrim(coalesce(p_payload->>'name_en', ''))) < 2 or char_length(btrim(coalesce(p_payload->>'hint_en', ''))) < 2
     or char_length(btrim(coalesce(p_payload->>'provider', ''))) < 2 or coalesce(p_payload->>'group_id', '') = '' then
    raise exception 'content_missing' using errcode = '22023';
  end if;
  if coalesce(p_payload->>'fee', '') !~ '^([1-9][0-9]{0,8})?$' then
    raise exception 'content_bad_fee' using errcode = '22023';
  end if;

  if v_new then
    v_base := left(coalesce(nullif(btrim(regexp_replace(lower(p_payload->>'name_en'), '[^a-z0-9]+', '_', 'g'), '_'), ''), 'service'), 50);
    v_base := btrim(v_base, '_');
    v_slug := v_base;
    while exists (select 1 from public.app_services where slug = v_slug) loop
      n := n + 1;
      v_slug := v_base || '_' || n;
    end loop;
    insert into public.app_services (slug, group_id, provider, url, name_en, hint_en, position)
    values (v_slug, p_payload->>'group_id', btrim(p_payload->>'provider'), coalesce(btrim(p_payload->>'url'), ''), btrim(p_payload->>'name_en'), btrim(p_payload->>'hint_en'),
            (select coalesce(max(position), 0) + 10 from public.app_services))
    returning * into s;
    v_id := s.id;
  else
    select * into s from public.app_services where id = v_id for update;
    if s.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
    if s.state = 'removed' then raise exception 'content_removed' using errcode = '22023'; end if;
    if (p_payload->>'expected_version')::integer is distinct from s.version then
      raise exception 'content_stale' using errcode = '22023';
    end if;
    if s.state = 'published' and not public.app_content_can_publish(v_role) then
      raise exception 'content_locked' using errcode = '22023';
    end if;
  end if;
  if (p_publish or s.state = 'published') and not coalesce(p_checked, false) then
    raise exception 'content_unchecked' using errcode = '22023';
  end if;

  update public.app_services set
    group_id = p_payload->>'group_id',
    provider = btrim(p_payload->>'provider'),
    fee = nullif(p_payload->>'fee', '')::integer,
    url = coalesce(btrim(p_payload->>'url'), ''),
    menu_code = nullif(btrim(p_payload->>'menu_code'), ''),
    name_en = btrim(p_payload->>'name_en'),
    name_fr = nullif(btrim(p_payload->>'name_fr'), ''),
    name_rw = nullif(btrim(p_payload->>'name_rw'), ''),
    hint_en = btrim(p_payload->>'hint_en'),
    hint_fr = nullif(btrim(p_payload->>'hint_fr'), ''),
    hint_rw = nullif(btrim(p_payload->>'hint_rw'), ''),
    position = coalesce(nullif(p_payload->>'position', '')::integer, position),
    state = case when p_publish then 'published' else state end,
    checked_on = case when p_checked then (now() at time zone 'Africa/Kigali')::date else checked_on end,
    version = case when v_new then version else version + 1 end
  where id = v_id
  returning * into s;

  if s.state = 'published' then perform public.app_service_assert_publishable(v_id); end if;
  perform public.app_service_keep_version(v_id, p_payload->>'reason');
  perform public.console_audit_internal(v_role, case when s.state = 'published' then 'app_content.service_published' else 'app_content.service_saved' end,
    'app_service', v_id::text, 'success', jsonb_build_object('new', v_new, 'version', s.version));
  return v_id;
end;
$$;

-- pause: phones hide it until it is published again. remove: gone for good.
create function public.console_app_service_hide(p_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('publish_app_content');
begin
  if p_action not in ('pause', 'remove') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  update public.app_services
     set state = case p_action when 'pause' then 'paused' else 'removed' end, version = version + 1
   where id = p_id and state <> 'removed' and (p_action = 'remove' or state = 'published');
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.app_service_keep_version(p_id, p_reason);
  perform public.console_audit_internal(v_role, 'app_content.service_' || p_action, 'app_service', p_id::text);
end;
$$;

-- The codes, amounts and categories. Always live, so always checked and published together.
create function public.console_app_settings_save(p_content jsonb, p_expected_version integer, p_checked boolean default false, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.console_assert('publish_app_content');
  a public.app_settings%rowtype;
begin
  if not coalesce(p_checked, false) then raise exception 'content_unchecked' using errcode = '22023'; end if;
  select * into a from public.app_settings for update;
  if p_expected_version is distinct from a.version then raise exception 'content_stale' using errcode = '22023'; end if;
  perform public.app_settings_assert(p_content);
  if exists (select 1 from public.app_services s where s.state <> 'removed'
              and not exists (select 1 from jsonb_array_elements(p_content->'groups') g where g->>'id' = s.group_id)) then
    raise exception 'content_category_used' using errcode = '22023';
  end if;
  update public.app_settings set content = p_content, version = version + 1, checked_on = (now() at time zone 'Africa/Kigali')::date
  returning * into a;
  insert into public.app_content_versions (version, snapshot, reason, changed_by)
  values (a.version, a.content, nullif(btrim(p_reason), ''), auth.uid());
  perform public.console_audit_internal(v_role, 'app_content.settings_published', 'app_settings', null, 'success', jsonb_build_object('version', a.version));
  return a.version;
end;
$$;

revoke all on function public.app_content(text) from public, anon;
revoke all on function public.console_app_content(uuid) from public, anon;
revoke all on function public.console_app_service_save(jsonb, boolean, boolean) from public, anon;
revoke all on function public.console_app_service_hide(uuid, text, text) from public, anon;
revoke all on function public.console_app_settings_save(jsonb, integer, boolean, text) from public, anon;
grant execute on function public.app_content(text) to authenticated;
grant execute on function public.console_app_content(uuid) to authenticated;
grant execute on function public.console_app_service_save(jsonb, boolean, boolean) to authenticated;
grant execute on function public.console_app_service_hide(uuid, text, text) to authenticated;
grant execute on function public.console_app_settings_save(jsonb, integer, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Today's content, exactly as the app has it (sources:
-- oneledger-mobile/docs/government-services-rwanda.md)
-- ---------------------------------------------------------------------------
insert into public.app_settings (content, checked_on) values ('{"irembo_bill_mtn": "*182*3*7*{bill}#", "irembo_bill_airtel": "*182*4*5*1*{bill}#", "bill_starts": ["88", "87"], "amounts": [500, 1000, 1500, 2000, 5000, 10000], "balance_mtn": "*182*6*1#", "balance_airtel": "", "airtel_menu": "*500#", "ekash_code": "*182*1*2*{receiver}*{amount}#", "ekash_limit": 10000000, "groups": [{"id": "police", "en": "Police and vehicles", "fr": "Police et véhicules"}, {"id": "health", "en": "Health and savings", "fr": "Santé et épargne"}, {"id": "identity", "en": "ID and travel", "fr": "Identité et voyage"}, {"id": "family", "en": "Family and residence", "fr": "Famille et résidence"}, {"id": "justice", "en": "Justice and documents", "fr": "Justice et documents"}, {"id": "education", "en": "Education", "fr": "Éducation"}, {"id": "land", "en": "Land and building", "fr": "Terrain et construction"}, {"id": "taxes", "en": "Taxes (RRA)", "fr": "Impôts (RRA)"}]}'::jsonb, '2026-12-26');

insert into public.app_services (slug, group_id, provider, fee, url, menu_code, name_en, name_fr, hint_en, hint_fr, position, state, checked_on) values
  ('traffic_fines', 'police', 'Rwanda National Police', null, 'https://new.irembo.gov.rw/service/details?keyword=Traffic%20Fines&id=8431a2ed-87f5-416a-90d3-fc48e230393c', '*909#', 'Traffic fines', 'Amendes de circulation', 'Have the plate number and the TIN on the yellow card, or the ticket number. The bill expires in 1 hour.', 'Préparez la plaque et le TIN de la carte jaune, ou le numéro du procès-verbal. La facture expire au bout d’une heure.', 10, 'published', '2026-12-26'),
  ('driving_test_provisional', 'police', 'Rwanda National Police', 5000, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Provisional driving test', 'Examen du permis provisoire', 'Register on Irembo with your National ID, then pay the bill within 8 hours.', 'Inscrivez-vous sur Irembo avec votre carte d’identité, puis payez la facture dans les 8 heures.', 20, 'published', '2026-12-26'),
  ('driving_test_definitive', 'police', 'Rwanda National Police', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Definitive driving test', 'Examen du permis définitif', '10,000 RWF at most centres; Busanza costs more. Have your National ID and provisional licence number. Pay within 8 hours.', '10 000 RWF dans la plupart des centres ; Busanza coûte plus cher. Préparez votre carte d’identité et le numéro du permis provisoire. Payez dans les 8 heures.', 30, 'published', '2026-12-26'),
  ('licence_renewal', 'police', 'Rwanda National Police', 5000, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Driving licence renewal', 'Renouvellement du permis de conduire', 'Apply on Irembo with your National ID, then pay the bill.', 'Faites la demande sur Irembo avec votre carte d’identité, puis payez la facture.', 40, 'published', '2026-12-26'),
  ('licence_replacement', 'police', 'Rwanda National Police', 50000, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Driving licence replacement', 'Remplacement du permis de conduire', 'Visit the police first: they give you the billing number.', 'Passez d’abord à la police : elle vous donne le numéro de facture.', 50, 'published', '2026-12-26'),
  ('vehicle_inspection', 'police', 'Rwanda National Police', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Vehicle inspection', 'Contrôle technique', 'Have the plate number and TIN. The bill starts with 87 and expires in 1 hour.', 'Préparez la plaque et le TIN. La facture commence par 87 et expire au bout d’une heure.', 60, 'published', '2026-12-26'),
  ('mutuelle', 'health', 'RSSB', null, 'https://new.irembo.gov.rw/service/details?keyword=Community%20Based%20Health%20Insurance(Mutuelle)&id=96a74ce0-7cff-4210-b1f2-38cd7f30d1fb', '*909#', 'Mutuelle de Santé', 'Mutuelle de Santé', 'Have the National ID of the head of the household. The amount depends on the household.', 'Préparez le numéro d’identité du chef de ménage. Le montant dépend du ménage.', 70, 'published', '2026-12-26'),
  ('ejo_heza', 'health', 'RSSB', null, 'https://ejoheza.rssb.rw/en/about', '*506#', 'Ejo Heza savings', 'Épargne Ejo Heza', 'Long-term savings with RSSB. You choose how much to save. You need your National ID to open an account.', 'Épargne à long terme avec la RSSB. Vous choisissez le montant. Il faut votre carte d’identité pour ouvrir un compte.', 80, 'published', '2026-12-26'),
  ('yellow_fever', 'health', 'RBC', 15000, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Yellow fever vaccination', 'Vaccin contre la fièvre jaune', 'Apply on Irembo with a National ID, a child''s application number or a passport.', 'Faites la demande sur Irembo avec une carte d’identité, le numéro de demande de l’enfant ou un passeport.', 90, 'published', '2026-12-26'),
  ('national_id', 'identity', 'NIDA', 500, 'https://irembo.gov.rw/home/citizen/all_services', null, 'National ID, first time', 'Première carte d’identité', 'Have the citizen application number.', 'Préparez le numéro de demande du citoyen.', 100, 'published', '2026-12-26'),
  ('national_id_replacement', 'identity', 'NIDA', 1500, 'https://irembo.gov.rw/home/citizen/all_services', null, 'National ID replacement', 'Remplacement de la carte d’identité', 'For a lost or damaged ID. The bill comes once the request is approved. A temporary certificate costs 3,000 RWF more.', 'En cas de perte ou de dégradation. La facture arrive une fois la demande acceptée. Une attestation provisoire coûte 3 000 RWF de plus.', 110, 'published', '2026-12-26'),
  ('passport', 'identity', 'DGIE', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Passport, first time', 'Premier passeport', 'Ordinary adult passport: 100,000 RWF for 10 years. Child: 25,000 RWF.', 'Passeport ordinaire adulte : 100 000 RWF pour 10 ans. Enfant : 25 000 RWF.', 120, 'published', '2026-12-26'),
  ('passport_replacement', 'identity', 'DGIE', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Passport replacement', 'Remplacement du passeport', 'Ordinary adult passport: 100,000 RWF if it expired, otherwise 150,000 RWF.', 'Passeport ordinaire adulte : 100 000 RWF s’il a expiré, sinon 150 000 RWF.', 130, 'published', '2026-12-26'),
  ('laissez_passer', 'identity', 'DGIE', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Laissez-passer', 'Laissez-passer', '10,000 RWF for an adult, 5,000 RWF for a child.', '10 000 RWF pour un adulte, 5 000 RWF pour un enfant.', 140, 'published', '2026-12-26'),
  ('visa', 'identity', 'DGIE', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Visa', 'Visa', 'The fee depends on the visa. Some are free.', 'Le tarif dépend du visa. Certains sont gratuits.', 150, 'published', '2026-12-26'),
  ('immigration_penalties', 'identity', 'DGIE', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Immigration penalties', 'Pénalités d’immigration', 'Have your National ID or passport number.', 'Préparez votre numéro d’identité ou de passeport.', 160, 'published', '2026-12-26'),
  ('birth_certificate', 'family', 'MINALOC', 500, 'https://irembo.gov.rw/home/citizen/all_services', '*909#', 'Birth certificate', 'Certificat de naissance', 'Have a National ID or the child''s application number.', 'Préparez une carte d’identité ou le numéro de demande de l’enfant.', 170, 'published', '2026-12-26'),
  ('birth_record', 'family', 'MINALOC', 1500, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Birth record', 'Acte de naissance', 'Have a National ID, application number or NIN.', 'Préparez une carte d’identité, un numéro de demande ou un NIN.', 180, 'published', '2026-12-26'),
  ('marriage_certificate', 'family', 'MINALOC', 500, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Marriage certificate', 'Certificat de mariage', 'Have your National ID.', 'Préparez votre carte d’identité.', 190, 'published', '2026-12-26'),
  ('civil_marriage', 'family', 'MINALOC', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Civil marriage', 'Mariage civil', 'Free on Thursdays. 50,000 RWF on other days.', 'Gratuit le jeudi. 50 000 RWF les autres jours.', 200, 'published', '2026-12-26'),
  ('single_certificate', 'family', 'MINALOC', 500, 'https://irembo.gov.rw/home/citizen/all_services', '*909#', 'Certificate of being single', 'Certificat de célibat', 'Have your National ID.', 'Préparez votre carte d’identité.', 210, 'published', '2026-12-26'),
  ('residence_certificate', 'family', 'MINALOC', 1500, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Certificate of residence', 'Certificat de résidence', 'Have your National ID or passport.', 'Préparez votre carte d’identité ou votre passeport.', 220, 'published', '2026-12-26'),
  ('criminal_record', 'justice', 'NPPA', 1200, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Criminal record certificate', 'Extrait de casier judiciaire', 'Have your National ID or foreigner ID.', 'Préparez votre carte d’identité ou votre carte d’étranger.', 230, 'published', '2026-12-26'),
  ('notary', 'justice', 'MINIJUST', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Notary services', 'Services notariaux', 'The fee depends on the document.', 'Le tarif dépend du document.', 240, 'published', '2026-12-26'),
  ('apostille', 'justice', 'MINAFFET', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Apostille and legalisation', 'Apostille et légalisation', '10,000 RWF for countries that use the Apostille, otherwise free.', '10 000 RWF pour les pays qui utilisent l’apostille, sinon gratuit.', 250, 'published', '2026-12-26'),
  ('equivalence_school', 'education', 'NESA', 1000, 'https://irembo.gov.rw/home/citizen/all_services', null, 'School certificate equivalence', 'Équivalence de certificat scolaire', 'For primary and secondary certificates from abroad.', 'Pour les certificats du primaire et du secondaire obtenus à l’étranger.', 260, 'published', '2026-12-26'),
  ('equivalence_higher', 'education', 'HEC', null, 'https://new.irembo.gov.rw/service/details?keyword=Application%20for%20Equating%20Foreign%20Qualifications%20-%20Higher%20Education&id=6a1fb75c-f118-404c-9a78-338cd4326c6f', null, 'Degree equivalence', 'Équivalence de diplôme', 'For university degrees from abroad. 60,000 RWF for Rwandans, 120 USD for others.', 'Pour les diplômes universitaires obtenus à l’étranger. 60 000 RWF pour les Rwandais, 120 USD pour les autres.', 270, 'published', '2026-12-26'),
  ('land_transfer', 'land', 'NLA', null, 'https://irembo.gov.rw/home/citizen/all_services', null, 'Land title transfer', 'Transfert de titre foncier', 'Have the plot number (UPI) and your ID. An exchange costs 1,500 RWF; a sale is listed as free.', 'Préparez le numéro de parcelle (UPI) et votre carte d’identité. Un échange coûte 1 500 RWF ; une vente est indiquée comme gratuite.', 280, 'published', '2026-12-26'),
  ('construction_permit', 'land', 'RHA', null, 'https://new.irembo.gov.rw/service/details?keyword=New%20Construction%20Permit&id=959e4951-b87f-4b02-b63d-0eb9a0ee3a23', null, 'Construction permit', 'Permis de construire', 'Have the plot number (UPI). 20,000 to 200,000 RWF, by floor area. Pay within 15 days.', 'Préparez le numéro de parcelle (UPI). De 20 000 à 200 000 RWF selon la surface. Payez dans les 15 jours.', 290, 'published', '2026-12-26'),
  ('water_connection', 'land', 'WASAC', 20000, 'https://new.irembo.gov.rw/service/details?keyword=Water%20Connection%20Request&id=a12cef5a-f9c6-4f86-9d11-a016f5a68243', null, 'New water connection', 'Nouveau raccordement à l’eau', 'Apply on Irembo. To pay a water bill, use Utilities.', 'Faites la demande sur Irembo. Pour payer une facture d’eau, allez dans les services d’eau et d’électricité.', 300, 'published', '2026-12-26'),
  ('domestic_taxes', 'taxes', 'RRA', null, 'https://etax.rra.gov.rw', null, 'Income tax, VAT and PAYE', 'Impôt sur le revenu, TVA et PAYE', 'Declare on E-Tax first to get the RRA reference number. Then dial *182#, choose to pay a bill, then RRA.', 'Déclarez d’abord sur E-Tax pour obtenir le numéro de référence RRA. Composez ensuite *182#, choisissez de payer une facture, puis RRA.', 310, 'published', '2026-12-26'),
  ('property_tax', 'taxes', 'RRA', null, 'https://localgov.rra.gov.rw', null, 'Property tax', 'Impôt foncier', 'Declare first to get the RRA reference number. Due by 31 December.', 'Déclarez d’abord pour obtenir le numéro de référence RRA. À payer avant le 31 décembre.', 320, 'published', '2026-12-26'),
  ('rental_tax', 'taxes', 'RRA', null, 'https://localgov.rra.gov.rw', null, 'Rental income tax', 'Impôt sur les revenus locatifs', 'Declare first to get the RRA reference number. Due by 31 January.', 'Déclarez d’abord pour obtenir le numéro de référence RRA. À payer avant le 31 janvier.', 330, 'published', '2026-12-26'),
  ('trading_licence', 'taxes', 'RRA', null, 'https://localgov.rra.gov.rw', null, 'Trading licence', 'Patente', 'Declare first to get the RRA reference number. Due by 31 January.', 'Déclarez d’abord pour obtenir le numéro de référence RRA. À payer avant le 31 janvier.', 340, 'published', '2026-12-26'),
  ('road_levy', 'taxes', 'RRA', null, 'https://www.rra.gov.rw', '*800#', 'Road maintenance levy', 'Taxe d’entretien routier', 'Have the TIN and plate number. A car is 50,000 RWF; larger vehicles pay more. Due by 31 December.', 'Préparez le TIN et la plaque. 50 000 RWF pour une voiture, davantage pour les plus gros véhicules. À payer avant le 31 décembre.', 350, 'published', '2026-12-26');

insert into public.app_content_versions (service_id, version, snapshot, reason)
select s.id, s.version, to_jsonb(s.*), 'First list, from the app' from public.app_services s;
insert into public.app_content_versions (version, snapshot, reason)
select a.version, a.content, 'First values, from the app' from public.app_settings a;

-- The first list passes the same checks as everything after it.
select public.app_settings_assert(content) from public.app_settings;
select public.app_service_assert_publishable(id) from public.app_services;

-- Notification engagement foundation.
--
-- Extends the existing notification spine (notifications, enqueue_notification,
-- should_notify, push_devices, the push/email drainers). It does NOT add a
-- second engine. What is new:
--
--   1. notification_controls       global switches + limits (all engagement OFF)
--   2. user_notification_settings  per-user: engagement opt-in, push privacy
--                                  mode, quiet hours (in the user's timezone)
--   3. notification_templates      versioned, validated, approved copy
--   4. notification_campaigns      "Life with OneLedger" series definitions
--   5. notification_experiments    stable, deterministic A/B assignment
--   6. notification_suppressions   why an optional notification was NOT sent
--   7. notifications.*             template version, dedupe key, engagement flag
--   8. a policy gate (send_engagement_notification) in front of optional
--      messaging: kill switch, opt-out, caps, cooldown, quiet hours, window,
--      capability, rotation. Security / transactional producers are untouched.
--   9. claim_notification_pushes   re-issued: revalidates engagement rows at
--      dispatch, honours quiet hours, and defaults the lock-screen text to a
--      privacy-preserving form.
--  10. goal.milestone producer     25/50/75/90/100% savings milestones, once.
--
-- Everything here is inert until an operator turns a control on AND a
-- campaign is approved by a second person AND its templates are approved.
-- No provider, schedule or secret is touched by this migration.

-- ===========================================================================
-- 1. Controls
-- ===========================================================================
create table public.notification_controls (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,60}$'),
  enabled boolean not null default false,
  limit_value integer check (limit_value is null or limit_value >= 0),
  note text,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.notification_controls is
  'Operator switches and limits for optional (engagement) notifications. Every engagement switch ships OFF. capability.* rows record whether a promoted product capability has been verified; a campaign that requires one cannot send while it is off. Written only by console_notification_set_control (audited).';

insert into public.notification_controls (key, enabled, limit_value, note) values
  ('engagement', false, null, 'Master switch for every optional (campaign / Fold / education) notification. Off = nothing optional is created.'),
  ('engagement_push', false, null, 'Allows engagement notifications to be pushed to phones. In-app delivery is independent.'),
  ('engagement_weekly_cap', true, 3, 'Maximum proactive engagement notifications per user per rolling 7 days, across every campaign.'),
  ('capability.mobile_money_pay', false, null, 'Set only after the supported Mobile Money payment path has been verified end to end. Gates the Life After *182# series.'),
  ('capability.subscription_billing', false, null, 'Set only when a billing provider is connected and entitlement is authoritative. Gates trial/subscription messaging.');

alter table public.notification_controls enable row level security;
revoke all on public.notification_controls from anon, authenticated;
grant select, insert, update on public.notification_controls to service_role;

-- ===========================================================================
-- 2. Per-user settings
-- ===========================================================================
create table public.user_notification_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Optional product / habit / education messages in the in-app inbox.
  engagement_enabled boolean not null default true,
  -- Pushing those to the lock screen is a separate, explicit opt-in.
  engagement_push_enabled boolean not null default false,
  -- Fold-voiced copy. Off = the plain template wording is used instead.
  fold_enabled boolean not null default true,
  -- What a push may show on the lock screen. Private is the default.
  push_privacy text not null default 'private'
    check (push_privacy in ('private', 'standard', 'detailed')),
  quiet_hours_enabled boolean not null default true,
  quiet_start time not null default '21:00',
  quiet_end time not null default '07:00',
  updated_at timestamptz not null default now(),
  check (quiet_start <> quiet_end)
);

comment on table public.user_notification_settings is
  'One row per user who changed a notification setting; absence means the defaults above. Time zone comes from profiles.timezone. Written only through set_my_notification_settings.';

alter table public.user_notification_settings enable row level security;
create policy user_notification_settings_select_own on public.user_notification_settings
  for select to authenticated using (user_id = auth.uid());
revoke all on public.user_notification_settings from anon, authenticated;
grant select on public.user_notification_settings to authenticated;
grant select, insert, update, delete on public.user_notification_settings to service_role;

-- Internal: the effective settings for a user (defaults when no row).
create function public.notification_settings_for(p_user_id uuid)
returns public.user_notification_settings
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.user_notification_settings;
begin
  select * into r from public.user_notification_settings where user_id = p_user_id;
  if not found then
    r.user_id := p_user_id;
    r.engagement_enabled := true;
    r.engagement_push_enabled := false;
    r.fold_enabled := true;
    r.push_privacy := 'private';
    r.quiet_hours_enabled := true;
    r.quiet_start := '21:00';
    r.quiet_end := '07:00';
  end if;
  return r;
end;
$$;
revoke all on function public.notification_settings_for(uuid) from public;

create function public.get_my_notification_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.user_notification_settings;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  r := public.notification_settings_for(auth.uid());
  return jsonb_build_object(
    'engagement_enabled', r.engagement_enabled,
    'engagement_push_enabled', r.engagement_push_enabled,
    'fold_enabled', r.fold_enabled,
    'push_privacy', r.push_privacy,
    'quiet_hours_enabled', r.quiet_hours_enabled,
    'quiet_start', to_char(r.quiet_start, 'HH24:MI'),
    'quiet_end', to_char(r.quiet_end, 'HH24:MI'),
    'timezone', coalesce((select timezone from public.profiles where id = auth.uid()), 'Africa/Kigali')
  );
end;
$$;

create function public.set_my_notification_settings(
  p_engagement_enabled boolean default null,
  p_engagement_push_enabled boolean default null,
  p_fold_enabled boolean default null,
  p_push_privacy text default null,
  p_quiet_hours_enabled boolean default null,
  p_quiet_start time default null,
  p_quiet_end time default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  cur public.user_notification_settings;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_push_privacy is not null and p_push_privacy not in ('private', 'standard', 'detailed') then
    raise exception 'invalid_push_privacy' using errcode = '22023';
  end if;
  cur := public.notification_settings_for(v_uid);
  if coalesce(p_quiet_start, cur.quiet_start) = coalesce(p_quiet_end, cur.quiet_end) then
    raise exception 'invalid_quiet_hours' using errcode = '22023';
  end if;
  insert into public.user_notification_settings as s
    (user_id, engagement_enabled, engagement_push_enabled, fold_enabled,
     push_privacy, quiet_hours_enabled, quiet_start, quiet_end, updated_at)
  values (
    v_uid,
    coalesce(p_engagement_enabled, cur.engagement_enabled),
    coalesce(p_engagement_push_enabled, cur.engagement_push_enabled),
    coalesce(p_fold_enabled, cur.fold_enabled),
    coalesce(p_push_privacy, cur.push_privacy),
    coalesce(p_quiet_hours_enabled, cur.quiet_hours_enabled),
    coalesce(p_quiet_start, cur.quiet_start),
    coalesce(p_quiet_end, cur.quiet_end),
    now())
  on conflict (user_id) do update set
    engagement_enabled = excluded.engagement_enabled,
    -- Turning engagement off also turns its push off.
    engagement_push_enabled = excluded.engagement_push_enabled and excluded.engagement_enabled,
    fold_enabled = excluded.fold_enabled,
    push_privacy = excluded.push_privacy,
    quiet_hours_enabled = excluded.quiet_hours_enabled,
    quiet_start = excluded.quiet_start,
    quiet_end = excluded.quiet_end,
    updated_at = now();
  return public.get_my_notification_settings();
end;
$$;

revoke all on function public.get_my_notification_settings() from public;
revoke all on function public.set_my_notification_settings(boolean, boolean, boolean, text, boolean, time, time) from public;
grant execute on function public.get_my_notification_settings() to authenticated;
grant execute on function public.set_my_notification_settings(boolean, boolean, boolean, text, boolean, time, time) to authenticated;

-- Quiet hours are evaluated in the user's own time zone at the given instant,
-- so a DST change simply moves the instant, never the wall-clock rule.
create function public.notification_in_quiet_hours(
  p_user_id uuid,
  p_at timestamptz default now()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.user_notification_settings;
  v_tz text;
  v_local time;
begin
  s := public.notification_settings_for(p_user_id);
  if not s.quiet_hours_enabled then
    return false;
  end if;
  select coalesce(timezone, 'Africa/Kigali') into v_tz from public.profiles where id = p_user_id;
  v_tz := coalesce(v_tz, 'Africa/Kigali');
  v_local := (p_at at time zone v_tz)::time;
  if s.quiet_start > s.quiet_end then
    return v_local >= s.quiet_start or v_local < s.quiet_end;
  end if;
  return v_local >= s.quiet_start and v_local < s.quiet_end;
end;
$$;
revoke all on function public.notification_in_quiet_hours(uuid, timestamptz) from public;
grant execute on function public.notification_in_quiet_hours(uuid, timestamptz) to service_role;

-- ===========================================================================
-- 3. Campaigns (defined before templates, which reference them)
-- ===========================================================================
create table public.notification_campaigns (
  campaign_key text primary key check (campaign_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  series text not null check (series in (
    'life_after_182', 'fold_says', 'money_moments', 'small_wins',
    'did_you_know', 'your_money_your_story', 'after_hours',
    'financial_awareness', 'activation', 'reengagement')),
  name text not null check (char_length(btrim(name)) between 3 and 120),
  objective text check (objective is null or char_length(objective) <= 500),
  status text not null default 'draft' check (status in (
    'draft', 'pending_approval', 'approved', 'active', 'paused',
    'completed', 'rejected', 'cancelled', 'archived')),
  -- Audience: a closed set of criteria. No free-form query is accepted.
  min_account_age_days integer not null default 0 check (min_account_age_days between 0 and 3650),
  locales text[] not null default array['en']::text[]
    check (locales <@ array['en', 'fr', 'rw']::text[] and cardinality(locales) >= 1),
  -- A promoted capability that must be verified (notification_controls key).
  requires_capability text check (requires_capability is null or requires_capability like 'capability.%'),
  weekly_cap integer not null default 1 check (weekly_cap between 1 and 7),
  cooldown_hours integer not null default 72 check (cooldown_hours between 1 and 2160),
  window_start time not null default '10:00',
  window_end time not null default '18:00',
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (window_start < window_end),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  -- Separation of duties: the approver is never the author.
  check (approved_by is null or created_by is null or approved_by <> created_by),
  check (status not in ('approved', 'active', 'paused', 'completed') or approved_at is not null)
);

comment on table public.notification_campaigns is
  'A "Life with OneLedger" series. Lifecycle draft -> pending_approval -> approved -> active (-> paused/completed/cancelled/archived); approval requires a second person. Written only by the console_notification_* RPCs (audited).';

alter table public.notification_campaigns enable row level security;
revoke all on public.notification_campaigns from anon, authenticated;
grant select, insert, update on public.notification_campaigns to service_role;

-- ===========================================================================
-- 4. Templates: versioned, validated, immutable once approved
-- ===========================================================================
create function public.notification_template_problems(
  p_title text,
  p_body text,
  p_destination text
)
returns text[]
language plpgsql
immutable
as $$
declare
  v_problems text[] := array[]::text[];
  v_allowed text[] := array['first_name','period','category','percent','budget_name',
    'goal_name','plan','trial_end','renewal_date','currency'];
  v_var text;
  v_text text := coalesce(p_title, '') || ' ' || coalesce(p_body, '');
begin
  for v_var in select m[1] from regexp_matches(v_text, '\{([^{}]*)\}', 'g') as m loop
    if not (v_var = any (v_allowed)) then
      v_problems := v_problems || ('unknown_variable:' || left(v_var, 30))::text;
    end if;
  end loop;
  if v_text ~ '[<>]' then
    v_problems := v_problems || 'markup_not_allowed'::text;
  end if;
  if v_text ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]' then
    v_problems := v_problems || 'control_characters'::text;
  end if;
  -- A template is authored text: it must not embed a money amount.
  if v_text ~* '[0-9][0-9.,]*\s*(rwf|frw|usd|eur|\$)' then
    v_problems := v_problems || 'embedded_amount'::text;
  end if;
  if p_destination is null or p_destination not in (
    'overview', 'notifications', 'transactions', 'pay', 'budgets', 'goals',
    'insights', 'reports', 'subscription', 'security', 'notification_prefs') then
    v_problems := v_problems || 'invalid_destination'::text;
  end if;
  return v_problems;
end;
$$;
revoke all on function public.notification_template_problems(text, text, text) from public;
grant execute on function public.notification_template_problems(text, text, text) to service_role;

create table public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null check (template_key ~ '^[a-z0-9][a-z0-9_.-]{2,80}$'),
  version integer not null default 1 check (version >= 1),
  locale text not null check (locale in ('en', 'fr', 'rw')),
  campaign_key text references public.notification_campaigns (campaign_key),
  title text not null check (char_length(title) between 1 and 65),
  body text not null check (char_length(body) between 1 and 178),
  -- A logical destination, resolved per client. Never a URL.
  destination text not null default 'overview',
  style text not null check (style in ('playful', 'intelligent', 'supportive', 'informative', 'protective')),
  priority text not null default 'low' check (priority in ('critical', 'high', 'normal', 'low')),
  -- Fold may voice this message. Never for protective copy.
  fold_voiced boolean not null default false,
  -- A human fluent in the language has reviewed it (required for non-English).
  translation_reviewed boolean not null default false,
  status text not null default 'draft' check (status in (
    'draft', 'pending_approval', 'approved', 'rejected', 'retired')),
  created_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (template_key, version, locale),
  check (not (style = 'protective' and fold_voiced)),
  check (not (priority in ('critical', 'high') and style in ('playful', 'supportive'))),
  check (approved_by is null or created_by is null or approved_by <> created_by),
  check (status <> 'approved' or approved_at is not null),
  check (status <> 'approved' or locale = 'en' or translation_reviewed)
);

comment on table public.notification_templates is
  'Versioned notification copy. Content columns are frozen once a template is approved (edit = new version) so historical deliveries stay reproducible. Written only by the console_notification_* RPCs (audited).';

create index idx_notification_templates_campaign
  on public.notification_templates (campaign_key, status, locale);

alter table public.notification_templates enable row level security;
revoke all on public.notification_templates from anon, authenticated;
grant select, insert, update on public.notification_templates to service_role;

create function public.notification_templates_guard()
returns trigger
language plpgsql
as $$
declare
  v_problems text[];
begin
  if tg_op = 'DELETE' then
    if old.status in ('approved', 'retired') then
      raise exception 'approved_template_is_immutable' using errcode = '42501';
    end if;
    return old;
  end if;

  v_problems := public.notification_template_problems(new.title, new.body, new.destination);
  if cardinality(v_problems) > 0 and new.status in ('pending_approval', 'approved') then
    raise exception 'template_invalid: %', array_to_string(v_problems, ',') using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' and old.status in ('approved', 'retired') and (
       new.title is distinct from old.title or new.body is distinct from old.body
    or new.destination is distinct from old.destination or new.locale is distinct from old.locale
    or new.template_key is distinct from old.template_key or new.version is distinct from old.version
    or new.campaign_key is distinct from old.campaign_key or new.style is distinct from old.style
    or new.fold_voiced is distinct from old.fold_voiced or new.priority is distinct from old.priority) then
    raise exception 'approved_template_is_immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.notification_templates_guard() from public;

create trigger notification_templates_guard_write
  before insert or update on public.notification_templates
  for each row execute function public.notification_templates_guard();
create trigger notification_templates_guard_delete
  before delete on public.notification_templates
  for each row execute function public.notification_templates_guard();

-- ===========================================================================
-- 5. Experiments: deterministic, stable assignment with a control group
-- ===========================================================================
create table public.notification_experiments (
  experiment_key text primary key check (experiment_key ~ '^[a-z][a-z0-9_]{2,60}$'),
  campaign_key text not null references public.notification_campaigns (campaign_key),
  hypothesis text not null check (char_length(btrim(hypothesis)) >= 10),
  primary_metric text not null check (char_length(btrim(primary_metric)) >= 3),
  guardrails text,
  -- Share of eligible users held out and sent nothing (0-90%).
  control_pct integer not null default 10 check (control_pct between 0 and 90),
  -- [{"template_key": "...", "weight": 1}, ...]
  variants jsonb not null check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) between 1 and 5),
  status text not null default 'draft' check (status in ('draft', 'running', 'stopped', 'completed')),
  created_by uuid references auth.users (id) on delete set null,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.notification_experiments is
  'Optional-engagement experiments only. Security, billing and transactional notifications are never experiment targets (they have no campaign). Written only by the console RPCs.';

alter table public.notification_experiments enable row level security;
revoke all on public.notification_experiments from anon, authenticated;
grant select, insert, update on public.notification_experiments to service_role;

create table public.notification_experiment_assignments (
  experiment_key text not null references public.notification_experiments (experiment_key) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  variant text not null,
  assigned_at timestamptz not null default now(),
  primary key (experiment_key, user_id)
);

alter table public.notification_experiment_assignments enable row level security;
revoke all on public.notification_experiment_assignments from anon, authenticated;
grant select, insert on public.notification_experiment_assignments to service_role;

-- A user keeps the variant they were first given. 'control' = send nothing.
create function public.notification_assign_variant(p_experiment_key text, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.notification_experiments;
  v_existing text;
  v_bucket integer;
  v_pick integer;
  v_total numeric := 0;
  v_acc numeric := 0;
  v_variant text := null;
  v jsonb;
begin
  select variant into v_existing
  from public.notification_experiment_assignments
  where experiment_key = p_experiment_key and user_id = p_user_id;
  if found then
    return v_existing;
  end if;

  select * into e from public.notification_experiments
  where experiment_key = p_experiment_key and status = 'running';
  if not found then
    return null;
  end if;

  v_bucket := (abs(hashtextextended(p_experiment_key || ':ctl:' || p_user_id::text, 0)) % 100)::integer;
  if v_bucket < e.control_pct then
    v_variant := 'control';
  else
    for v in select * from jsonb_array_elements(e.variants) loop
      v_total := v_total + greatest(coalesce((v ->> 'weight')::numeric, 1), 0);
    end loop;
    v_pick := (abs(hashtextextended(p_experiment_key || ':var:' || p_user_id::text, 0)) % 10000)::integer;
    for v in select * from jsonb_array_elements(e.variants) loop
      v_acc := v_acc + greatest(coalesce((v ->> 'weight')::numeric, 1), 0);
      if v_total > 0 and v_pick < (v_acc / v_total) * 10000 then
        v_variant := v ->> 'template_key';
        exit;
      end if;
    end loop;
    v_variant := coalesce(v_variant, (e.variants -> 0) ->> 'template_key');
  end if;

  insert into public.notification_experiment_assignments (experiment_key, user_id, variant)
  values (p_experiment_key, p_user_id, v_variant)
  on conflict (experiment_key, user_id) do nothing;

  select variant into v_variant
  from public.notification_experiment_assignments
  where experiment_key = p_experiment_key and user_id = p_user_id;
  return v_variant;
end;
$$;
revoke all on function public.notification_assign_variant(text, uuid) from public;
grant execute on function public.notification_assign_variant(text, uuid) to service_role;

-- ===========================================================================
-- 6. Suppression record
-- ===========================================================================
create table public.notification_suppressions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  campaign_key text,
  template_key text,
  reason text not null check (reason in (
    'engagement_disabled', 'user_opted_out', 'campaign_inactive', 'capability_unavailable',
    'weekly_cap', 'campaign_cap', 'cooldown', 'quiet_hours', 'outside_window',
    'not_eligible', 'no_template', 'experiment_control', 'no_personal_space', 'duplicate')),
  created_at timestamptz not null default now()
);

comment on table public.notification_suppressions is
  'Counts-only record of optional notifications that were deliberately not created, by reason. Feeds the console. Pruned by purge_notification_suppressions.';

create index idx_notification_suppressions_campaign
  on public.notification_suppressions (campaign_key, created_at desc);
create index idx_notification_suppressions_user
  on public.notification_suppressions (user_id, created_at desc);

alter table public.notification_suppressions enable row level security;
revoke all on public.notification_suppressions from anon, authenticated;
grant select, insert, delete on public.notification_suppressions to service_role;

create function public.purge_notification_suppressions(p_keep_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_count integer;
begin
  with gone as (
    delete from public.notification_suppressions
    where created_at < now() - make_interval(days => greatest(coalesce(p_keep_days, 90), 7))
    returning 1)
  select count(*) into v_count from gone;
  return v_count;
end;
$$;
revoke all on function public.purge_notification_suppressions(integer) from public;
grant execute on function public.purge_notification_suppressions(integer) to service_role;

-- ===========================================================================
-- 7. notifications: provenance + dedupe + engagement flag
-- ===========================================================================
alter table public.notifications
  add column engagement boolean not null default false,
  add column campaign_key text,
  add column template_id uuid references public.notification_templates (id) on delete set null,
  add column template_version integer,
  add column dedupe_key text check (dedupe_key is null or char_length(dedupe_key) <= 200),
  -- True only for authored copy that can safely show on a lock screen.
  add column push_safe boolean not null default false,
  add column priority text not null default 'normal'
    check (priority in ('critical', 'high', 'normal', 'low')),
  add column destination text;

-- One notification per (user, dedupe key, channel): concurrent producers,
-- retries and restarts cannot create a second one.
create unique index idx_notifications_dedupe
  on public.notifications (user_id, dedupe_key, channel)
  where dedupe_key is not null;

create index idx_notifications_engagement_recent
  on public.notifications (user_id, created_at desc)
  where engagement;

create index idx_notifications_campaign
  on public.notifications (campaign_key, created_at desc)
  where campaign_key is not null;

-- ===========================================================================
-- 8. Event catalogue / defaults: add goal.milestone (start: 20270203000100)
-- ===========================================================================
create or replace function public.notification_event_catalog()
returns table (
  event_key text,
  label text,
  default_in_app boolean,
  default_email boolean,
  security_notable boolean
)
language sql
stable
as $$
  select *
  from (
    values
      ('transaction.large',       'Large transactions',           true,  false, false),
      ('budget.threshold_75',     'A budget reaches 75%',         false, false, false),
      ('budget.threshold_90',     'A budget reaches 90%',         true,  false, false),
      ('budget.exceeded',         'A budget is exceeded',         true,  true,  false),
      ('goal.contribution',       'A goal contribution is added', true,  false, false),
      ('goal.milestone',          'A savings goal reaches a milestone', true, false, false),
      ('member.joined',           'A member joins',               true,  true,  true),
      ('member.removed',          'A member is removed',          true,  true,  true),
      ('owner.transferred',       'Ownership is transferred',     true,  true,  true),
      ('source.sharing_changed',  'An account''s sharing changes', true, true,  true),
      ('report.weekly',           'Weekly summary',               false, true,  false),
      ('report.monthly',          'Monthly report',               false, true,  false),
      ('report.daily',            'Daily summary',                false, false, false),
      ('insight.forecast_update', 'Forecast & spending insights', true,  false, false),
      ('payment_request.activity', 'Payment request updates', true, false, false),
      ('referral.activity', 'Referral review updates', true, false, false)
  ) as c(event_key, label, default_in_app, default_email, security_notable);
$$;

create or replace function public.notification_default_enabled(
  p_event_key text,
  p_channel text
)
returns boolean
language sql
immutable
as $$
  select case
    when public.notification_event_is_security_notable(p_event_key) then true
    when p_channel = 'in_app' then p_event_key in (
      'transaction.large', 'budget.threshold_90', 'budget.exceeded',
      'goal.contribution', 'goal.milestone', 'insight.forecast_update',
      'payment_request.activity', 'referral.activity'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly'
    )
    else false
  end;
$$;

-- ===========================================================================
-- 9. enqueue_notification_once: enqueue_notification with a dedupe key
--    (same gate: should_notify per channel; never creates a duplicate).
-- ===========================================================================
create function public.enqueue_notification_once(
  p_workspace_id uuid,
  p_user_ids uuid[],
  p_event_key text,
  p_title text,
  p_body text,
  p_resource_type text,
  p_resource_id uuid,
  p_dedupe_key text,
  p_metadata jsonb default '{}'::jsonb,
  p_destination text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_written integer := 0;
  v_uid uuid;
  v_rows integer;
begin
  if p_dedupe_key is null or btrim(p_dedupe_key) = '' then
    raise exception 'dedupe_key_required' using errcode = '22023';
  end if;
  for v_uid in
    select m.user_id
    from public.workspace_memberships m
    where m.workspace_id = p_workspace_id
      and m.status = 'active'
      and (p_user_ids is null or m.user_id = any (p_user_ids))
  loop
    if public.should_notify(p_workspace_id, v_uid, p_event_key, 'in_app') then
      insert into public.notifications
        (workspace_id, user_id, event_key, channel, title, body, resource_type,
         resource_id, metadata, dedupe_key, destination)
      values
        (p_workspace_id, v_uid, p_event_key, 'in_app', p_title, p_body, p_resource_type,
         p_resource_id, coalesce(p_metadata, '{}'::jsonb), p_dedupe_key, p_destination)
      on conflict (user_id, dedupe_key, channel) where dedupe_key is not null do nothing;
      get diagnostics v_rows = row_count;
      v_written := v_written + v_rows;
    end if;
    if public.should_notify(p_workspace_id, v_uid, p_event_key, 'email') then
      insert into public.notifications
        (workspace_id, user_id, event_key, channel, title, body, resource_type,
         resource_id, metadata, dedupe_key, destination)
      values
        (p_workspace_id, v_uid, p_event_key, 'email', p_title, p_body, p_resource_type,
         p_resource_id, coalesce(p_metadata, '{}'::jsonb), p_dedupe_key, p_destination)
      on conflict (user_id, dedupe_key, channel) where dedupe_key is not null do nothing;
      get diagnostics v_rows = row_count;
      v_written := v_written + v_rows;
    end if;
  end loop;
  return v_written;
end;
$$;
comment on function public.enqueue_notification_once is
  'Internal: like enqueue_notification but idempotent on (user, dedupe key, channel). For producers that can fire more than once for the same fact (milestones, thresholds).';
revoke all on function public.enqueue_notification_once(uuid, uuid[], text, text, text, text, uuid, text, jsonb, text) from public;

-- ===========================================================================
-- 10. Savings milestones (authoritative source: financial_goals.current_amount_minor,
--     itself the recomputed sum of goal_contributions)
-- ===========================================================================
create function public.notify_goal_milestone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_pct integer;
  v_new_pct integer;
  v_threshold integer := null;
  v_t integer;
  v_recipients uuid[];
  v_title text;
  v_body text;
  v_name text;
begin
  if new.target_amount_minor <= 0 or new.status = 'archived' then
    return null;
  end if;
  v_old_pct := floor(old.current_amount_minor * 100.0 / new.target_amount_minor)::integer;
  v_new_pct := floor(new.current_amount_minor * 100.0 / new.target_amount_minor)::integer;
  foreach v_t in array array[25, 50, 75, 90, 100] loop
    if v_old_pct < v_t and v_new_pct >= v_t then
      v_threshold := v_t;  -- the highest threshold crossed by this change
    end if;
  end loop;
  if v_threshold is null then
    return null;
  end if;

  select coalesce(array_agg(distinct u), array[]::uuid[]) into v_recipients
  from (
    select gp.user_id as u from public.goal_participants gp where gp.goal_id = new.id
    union
    select new.created_by where new.created_by is not null
  ) r;
  if cardinality(v_recipients) = 0 then
    return null;
  end if;

  v_name := left(btrim(new.name), 60);
  if v_threshold = 100 then
    v_title := 'Goal reached';
    v_body := 'You reached your savings goal “' || v_name || '”.';
  else
    v_title := 'Getting closer!';
    v_body := 'You''re now ' || v_threshold || '% of the way towards “' || v_name || '”.';
  end if;

  perform public.enqueue_notification_once(
    new.workspace_id, v_recipients, 'goal.milestone', v_title, v_body,
    'goal', new.id, 'goal:' || new.id::text || ':milestone:' || v_threshold,
    jsonb_build_object('percent', v_threshold), 'goals');
  return null;
end;
$$;
revoke all on function public.notify_goal_milestone() from public, anon, authenticated;

create trigger notify_goal_milestone
  after update of current_amount_minor on public.financial_goals
  for each row
  when (new.current_amount_minor > old.current_amount_minor)
  execute function public.notify_goal_milestone();

-- ===========================================================================
-- 11. The engagement gate
-- ===========================================================================
create function public.notification_control_enabled(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select enabled from public.notification_controls where key = p_key), false);
$$;
revoke all on function public.notification_control_enabled(text) from public;

-- 'ok' or the reason an optional notification must not be created now.
create function public.notification_engagement_decision(
  p_user_id uuid,
  p_campaign_key text,
  p_now timestamptz default now()
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.notification_campaigns;
  s public.user_notification_settings;
  v_tz text;
  v_local time;
  v_cap integer;
begin
  if not public.notification_control_enabled('engagement') then
    return 'engagement_disabled';
  end if;
  s := public.notification_settings_for(p_user_id);
  if not s.engagement_enabled then
    return 'user_opted_out';
  end if;
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key;
  if not found or c.status <> 'active'
     or (c.starts_at is not null and p_now < c.starts_at)
     or (c.ends_at is not null and p_now >= c.ends_at) then
    return 'campaign_inactive';
  end if;
  if c.requires_capability is not null
     and not public.notification_control_enabled(c.requires_capability) then
    return 'capability_unavailable';
  end if;
  if not exists (
    select 1 from public.workspaces w
    join public.workspace_memberships m on m.workspace_id = w.id and m.user_id = p_user_id and m.status = 'active'
    where w.kind = 'personal' and w.created_by = p_user_id) then
    return 'no_personal_space';
  end if;

  select coalesce(timezone, 'Africa/Kigali') into v_tz from public.profiles where id = p_user_id;
  v_tz := coalesce(v_tz, 'Africa/Kigali');
  v_local := (p_now at time zone v_tz)::time;
  if public.notification_in_quiet_hours(p_user_id, p_now) then
    return 'quiet_hours';
  end if;
  if v_local < c.window_start or v_local >= c.window_end then
    return 'outside_window';
  end if;

  select coalesce((select limit_value from public.notification_controls where key = 'engagement_weekly_cap'), 3)
    into v_cap;
  if (select count(*) from public.notifications n
      where n.user_id = p_user_id and n.engagement and n.channel = 'in_app'
        and n.created_at > p_now - interval '7 days' and n.created_at <= p_now) >= v_cap then
    return 'weekly_cap';
  end if;
  if (select count(*) from public.notifications n
      where n.user_id = p_user_id and n.campaign_key = p_campaign_key and n.channel = 'in_app'
        and n.created_at > p_now - interval '7 days' and n.created_at <= p_now) >= c.weekly_cap then
    return 'campaign_cap';
  end if;
  if exists (select 1 from public.notifications n
      where n.user_id = p_user_id and n.campaign_key = p_campaign_key and n.channel = 'in_app'
        and n.created_at > p_now - make_interval(hours => c.cooldown_hours) and n.created_at <= p_now) then
    return 'cooldown';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.notification_engagement_decision(uuid, text, timestamptz) from public;
grant execute on function public.notification_engagement_decision(uuid, text, timestamptz) to service_role;

-- Substitute approved variables. Unresolved or unknown placeholders are an error.
create function public.notification_render(p_text text, p_vars jsonb)
returns text
language plpgsql
immutable
as $$
declare
  v_out text := coalesce(p_text, '');
  v_key text;
  v_val text;
begin
  for v_key in select m[1] from regexp_matches(v_out, '\{([^{}]*)\}', 'g') as m loop
    v_val := p_vars ->> v_key;
    if v_val is null
       or v_key not in ('first_name','period','category','percent','budget_name','goal_name',
                        'plan','trial_end','renewal_date','currency') then
      raise exception 'unresolved_variable:%', left(v_key, 30) using errcode = '22023';
    end if;
    v_val := left(regexp_replace(v_val, '[<>{}\x01-\x1f]', '', 'g'), 60);
    v_out := replace(v_out, '{' || v_key || '}', v_val);
  end loop;
  return v_out;
end;
$$;
revoke all on function public.notification_render(text, jsonb) from public;
grant execute on function public.notification_render(text, jsonb) to service_role;

-- Create one optional notification for one user, or record why not. Returns
-- 'sent' or the suppression reason. Safe to retry: the dedupe key makes a
-- repeat a no-op ('duplicate').
create function public.send_engagement_notification(
  p_user_id uuid,
  p_campaign_key text,
  p_template_key text,
  p_vars jsonb default '{}'::jsonb,
  p_now timestamptz default now()
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.notification_campaigns;
  t public.notification_templates;
  s public.user_notification_settings;
  v_decision text;
  v_locale text;
  v_workspace uuid;
  v_id uuid;
  v_title text;
  v_body text;
  v_dedupe text;
begin
  perform pg_advisory_xact_lock(hashtextextended('notif-engagement:' || p_user_id::text, 0));

  v_decision := public.notification_engagement_decision(p_user_id, p_campaign_key, p_now);
  if v_decision <> 'ok' then
    insert into public.notification_suppressions (user_id, campaign_key, template_key, reason)
    values (p_user_id, p_campaign_key, p_template_key, v_decision);
    return v_decision;
  end if;

  select * into c from public.notification_campaigns where campaign_key = p_campaign_key;
  select coalesce(locale, 'en') into v_locale from public.profiles where id = p_user_id;
  v_locale := coalesce(v_locale, 'en');
  if not (v_locale = any (c.locales)) then
    v_locale := 'en';
  end if;

  -- Latest approved version in the user's language, else English.
  select * into t from public.notification_templates
  where template_key = p_template_key and campaign_key = p_campaign_key
    and status = 'approved' and locale = v_locale
  order by version desc limit 1;
  if not found and v_locale <> 'en' then
    select * into t from public.notification_templates
    where template_key = p_template_key and campaign_key = p_campaign_key
      and status = 'approved' and locale = 'en'
    order by version desc limit 1;
  end if;
  if not found then
    insert into public.notification_suppressions (user_id, campaign_key, template_key, reason)
    values (p_user_id, p_campaign_key, p_template_key, 'no_template');
    return 'no_template';
  end if;

  s := public.notification_settings_for(p_user_id);
  -- Fold-voiced copy only when the user has not turned Fold off.
  if t.fold_voiced and not s.fold_enabled then
    insert into public.notification_suppressions (user_id, campaign_key, template_key, reason)
    values (p_user_id, p_campaign_key, p_template_key, 'not_eligible');
    return 'not_eligible';
  end if;

  v_title := public.notification_render(t.title, coalesce(p_vars, '{}'::jsonb));
  v_body := public.notification_render(t.body, coalesce(p_vars, '{}'::jsonb));

  select w.id into v_workspace
  from public.workspaces w
  where w.kind = 'personal' and w.created_by = p_user_id
  order by w.created_at, w.id limit 1;

  -- Reused once per quarter so a long-lived library can rotate, but never
  -- twice in the same quarter.
  v_dedupe := 'eng:' || p_campaign_key || ':' || p_template_key || ':' ||
              to_char(date_trunc('quarter', p_now), 'YYYY"Q"Q');

  insert into public.notifications
    (workspace_id, user_id, event_key, channel, title, body, resource_type,
     metadata, engagement, campaign_key, template_id, template_version,
     dedupe_key, push_safe, priority, destination, created_at)
  values
    (v_workspace, p_user_id, 'engagement.campaign', 'in_app', v_title, v_body, 'campaign',
     jsonb_build_object('series', c.series, 'locale', t.locale, 'style', t.style, 'fold', t.fold_voiced),
     true, p_campaign_key, t.id, t.version, v_dedupe, true, t.priority, t.destination, p_now)
  on conflict (user_id, dedupe_key, channel) where dedupe_key is not null do nothing
  returning id into v_id;

  if v_id is null then
    return 'duplicate';
  end if;
  return 'sent';
end;
$$;
revoke all on function public.send_engagement_notification(uuid, text, text, jsonb, timestamptz) from public;
grant execute on function public.send_engagement_notification(uuid, text, text, jsonb, timestamptz) to service_role;

-- Bounded, resumable campaign run. Pass the returned last_user_id back as
-- p_after_user until it comes back null.
create function public.run_engagement_campaign(
  p_campaign_key text,
  p_limit integer default 200,
  p_after_user uuid default null,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.notification_campaigns;
  e public.notification_experiments;
  v_user uuid;
  v_locale text;
  v_template text;
  v_variant text;
  v_result text;
  v_sent integer := 0;
  v_seen integer := 0;
  v_reasons jsonb := '{}'::jsonb;
  v_last uuid := null;
begin
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key;
  if not found or c.status <> 'active' then
    return jsonb_build_object('sent', 0, 'seen', 0, 'reasons', jsonb_build_object('campaign_inactive', 1), 'last_user_id', null);
  end if;
  select * into e from public.notification_experiments
  where campaign_key = p_campaign_key and status = 'running' limit 1;

  for v_user in
    select p.id
    from public.profiles p
    left join public.user_notification_settings s on s.user_id = p.id
    where p.created_at <= p_now - make_interval(days => c.min_account_age_days)
      and coalesce(s.engagement_enabled, true)
      and (p_after_user is null or p.id > p_after_user)
    order by p.id
    limit greatest(1, least(coalesce(p_limit, 200), 1000))
  loop
    v_seen := v_seen + 1;
    v_last := v_user;
    v_template := null;

    if e.experiment_key is not null then
      v_variant := public.notification_assign_variant(e.experiment_key, v_user);
      if v_variant = 'control' then
        insert into public.notification_suppressions (user_id, campaign_key, reason)
        values (v_user, p_campaign_key, 'experiment_control');
        v_reasons := jsonb_set(v_reasons, '{experiment_control}',
          to_jsonb(coalesce((v_reasons ->> 'experiment_control')::int, 0) + 1));
        continue;
      end if;
      v_template := v_variant;
    else
      select coalesce(locale, 'en') into v_locale from public.profiles where id = v_user;
      if not (coalesce(v_locale, 'en') = any (c.locales)) then v_locale := 'en'; end if;
      -- Rotation: the approved template this user has not had this quarter,
      -- in a stable per-user order.
      select t.template_key into v_template
      from (select distinct template_key from public.notification_templates
            where campaign_key = p_campaign_key and status = 'approved'
              and locale in (coalesce(v_locale, 'en'), 'en')) t
      where not exists (
        select 1 from public.notifications n
        where n.user_id = v_user and n.channel = 'in_app'
          and n.dedupe_key = 'eng:' || p_campaign_key || ':' || t.template_key || ':' ||
              to_char(date_trunc('quarter', p_now), 'YYYY"Q"Q'))
      order by hashtextextended(v_user::text || t.template_key, 0)
      limit 1;
    end if;

    if v_template is null then
      v_reasons := jsonb_set(v_reasons, '{no_template}',
        to_jsonb(coalesce((v_reasons ->> 'no_template')::int, 0) + 1));
      continue;
    end if;

    v_result := public.send_engagement_notification(v_user, p_campaign_key, v_template, '{}'::jsonb, p_now);
    if v_result = 'sent' then
      v_sent := v_sent + 1;
    else
      v_reasons := jsonb_set(v_reasons, array[v_result],
        to_jsonb(coalesce((v_reasons ->> v_result)::int, 0) + 1));
    end if;
  end loop;

  return jsonb_build_object(
    'sent', v_sent, 'seen', v_seen, 'reasons', v_reasons,
    'last_user_id', case when v_seen >= greatest(1, least(coalesce(p_limit, 200), 1000)) then v_last else null end);
end;
$$;
revoke all on function public.run_engagement_campaign(text, integer, uuid, timestamptz) from public;
grant execute on function public.run_engagement_campaign(text, integer, uuid, timestamptz) to service_role;

-- One scheduler tick: every active campaign, a few bounded pages each. Safe to
-- run often (caps, cooldowns and dedupe make repeats no-ops). Service role
-- only; a pg_cron job is written in supabase/scheduling/ but NOT applied.
create function public.run_active_engagement_campaigns(
  p_pages integer default 3,
  p_page_size integer default 200,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text;
  v_after uuid;
  v_page jsonb;
  v_i integer;
  v_out jsonb := '{}'::jsonb;
  v_sent integer;
begin
  if not public.notification_control_enabled('engagement') then
    return jsonb_build_object('skipped', 'engagement_disabled');
  end if;
  for v_key in select campaign_key from public.notification_campaigns
               where status = 'active' order by campaign_key loop
    v_after := null;
    v_sent := 0;
    for v_i in 1..greatest(1, least(coalesce(p_pages, 3), 20)) loop
      v_page := public.run_engagement_campaign(v_key, p_page_size, v_after, p_now);
      v_sent := v_sent + coalesce((v_page ->> 'sent')::integer, 0);
      v_after := nullif(v_page ->> 'last_user_id', '')::uuid;
      exit when v_after is null;
    end loop;
    v_out := v_out || jsonb_build_object(v_key, v_sent);
  end loop;
  return v_out;
end;
$$;
revoke all on function public.run_active_engagement_campaigns(integer, integer, timestamptz) from public;
grant execute on function public.run_active_engagement_campaigns(integer, integer, timestamptz) to service_role;

-- ===========================================================================
-- 12. Push: revalidate engagement at dispatch, honour quiet hours, default
--     to a lock-screen-safe form. Same signature and return shape as
--     20261221000000 so the Edge Function is unchanged.
-- ===========================================================================
create function public.notification_ignores_quiet_hours(p_event_key text)
returns boolean
language sql
immutable
as $$
  select public.notification_event_is_security_notable(p_event_key)
      or p_event_key like 'payment_request.%'
      or p_event_key like 'transaction.%'
      or p_event_key like 'billing.%'
      or p_event_key like 'subscription.%'
      or p_event_key like 'security.%';
$$;
revoke all on function public.notification_ignores_quiet_hours(text) from public;

-- What a push may show. Private (default): generic unless the copy is
-- authored, amount-free and flagged push_safe. Standard: verbatim except
-- financial topics. Detailed: verbatim.
create function public.notification_push_text(
  p_mode text,
  p_event_key text,
  p_push_safe boolean,
  p_title text,
  p_body text
)
returns table (title text, body text)
language plpgsql
immutable
as $$
declare
  v_financial boolean := p_event_key ~ '^(transaction|payment_request|insight|budget|goal|report|referral)\.';
begin
  if p_mode = 'detailed' or p_push_safe
     or (p_mode = 'standard' and not v_financial) then
    return query select p_title, p_body;
  elsif public.notification_event_is_security_notable(p_event_key) then
    return query select 'OneLedger'::text, 'You have a security update. Open OneLedger to review it.'::text;
  else
    return query select 'OneLedger'::text, 'You have a new notification.'::text;
  end if;
end;
$$;
revoke all on function public.notification_push_text(text, text, boolean, text, text) from public;

create function public.notification_push_allowed(
  p_user_id uuid,
  p_event_key text,
  p_engagement boolean,
  p_campaign_key text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.user_notification_settings;
begin
  if not public.notification_ignores_quiet_hours(p_event_key)
     and public.notification_in_quiet_hours(p_user_id, now()) then
    return false;
  end if;
  if not p_engagement then
    return true;
  end if;
  s := public.notification_settings_for(p_user_id);
  return public.notification_control_enabled('engagement')
     and public.notification_control_enabled('engagement_push')
     and s.engagement_enabled and s.engagement_push_enabled
     and exists (select 1 from public.notification_campaigns c
                 where c.campaign_key = p_campaign_key and c.status = 'active');
end;
$$;
revoke all on function public.notification_push_allowed(uuid, text, boolean, text) from public;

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

revoke all on function public.claim_notification_pushes(uuid, integer, integer) from public;
grant execute on function public.claim_notification_pushes(uuid, integer, integer) to service_role;

-- ===========================================================================
-- 13. Seed library: DRAFT only. Nothing below can send until a second person
--     approves each template and campaign and an operator turns the
--     'engagement' control on. Kinyarwanda rows are unreviewed drafts.
-- ===========================================================================
insert into public.notification_campaigns
  (campaign_key, series, name, objective, requires_capability, locales, weekly_cap, cooldown_hours)
values
  ('life_after_182', 'life_after_182', 'Life After *182#',
   'Invite people to try a supported OneLedger payment instead of a long USSD menu. Playful marketing only: OneLedger does not observe or claim to observe USSD use.',
   'capability.mobile_money_pay', array['en', 'rw'], 1, 168),
  ('money_moments', 'money_moments', 'Money Moments',
   'Encourage everyday financial awareness and a regular check-in.',
   null, array['en', 'rw'], 1, 120),
  ('fold_says', 'fold_says', 'Fold Says',
   'Give OneLedger a recognisable, friendly voice through Fold. Never used for security, payment failure or billing disputes.',
   null, array['en'], 1, 120);

insert into public.notification_templates
  (template_key, locale, campaign_key, title, body, destination, style, fold_voiced, translation_reviewed)
values
  -- Life After *182# (7.1)
  ('l182_still_dialing', 'en', 'life_after_182', 'Still dialing *182#? 👀', 'We thought you and OneLedger were past that stage.', 'pay', 'playful', false, false),
  ('l182_remember', 'en', 'life_after_182', 'Remember *182#?', 'Some habits deserve an upgrade.', 'pay', 'playful', false, false),
  ('l182_old_habits', 'en', 'life_after_182', 'Old habits die hard.', 'Your next Mobile Money transaction is just a few taps away.', 'pay', 'playful', false, false),
  ('l182_less_dialing', 'en', 'life_after_182', 'Less dialing, more living.', 'Make your next supported transaction with OneLedger.', 'pay', 'playful', false, false),
  ('l182_goodbye_menus', 'en', 'life_after_182', 'Goodbye, long menus.', 'Managing your money shouldn''t be complicated.', 'pay', 'playful', false, false),
  ('l182_checking_in', 'en', 'life_after_182', 'Just checking in 👀', 'I hope you''re no longer dialing *182# all the time.', 'pay', 'playful', false, false),
  ('l182_fingers', 'en', 'life_after_182', 'Your fingers deserve a break.', 'Explore a simpler way to make your next transaction.', 'pay', 'playful', false, false),
  ('l182_little_less', 'en', 'life_after_182', 'A little less dialing.', 'A little more convenience with OneLedger.', 'pay', 'playful', false, false),
  ('l182_long_way', 'en', 'life_after_182', 'Still taking the long way?', 'See what you can do directly from OneLedger.', 'pay', 'playful', false, false),
  ('l182_how_far', 'en', 'life_after_182', 'Look how far we''ve come.', 'Remember when every transaction started with a USSD code?', 'pay', 'playful', false, false),
  ('l182_worth_changing', 'en', 'life_after_182', 'Some habits are worth changing.', 'Try OneLedger for your next supported payment.', 'pay', 'playful', false, false),
  ('l182_one_less_code', 'en', 'life_after_182', 'One less code to remember.', 'Your financial companion is right here.', 'pay', 'playful', false, false),
  ('l182_still_dialing', 'rw', 'life_after_182', 'Uracyakoresha *182#? 👀', 'Gerageza uburyo bworoshye bwo gukora ibikorwa by''imari ukoresheje OneLedger.', 'pay', 'playful', false, false),
  -- Financial awareness (8.1) -> Money Moments
  ('mm_money_story', 'en', 'money_moments', 'Money has a story.', 'Do you know what yours is telling you this week?', 'insights', 'intelligent', false, false),
  ('mm_small_expenses', 'en', 'money_moments', 'Small expenses add up.', 'Take a moment to review your spending.', 'transactions', 'supportive', false, false),
  ('mm_payday', 'en', 'money_moments', 'Payday isn''t forever.', 'Give your money a plan before spending it.', 'budgets', 'supportive', false, false),
  ('mm_before_day_ends', 'en', 'money_moments', 'Before you call it a day…', 'Have you recorded today''s expenses?', 'transactions', 'supportive', false, false),
  ('mm_check_in', 'en', 'money_moments', 'A little financial check-in', 'Take a moment to review your financial activity.', 'overview', 'informative', false, false),
  ('mm_every_franc', 'en', 'money_moments', 'Every franc has a purpose.', 'See where your money has been going.', 'insights', 'supportive', false, false),
  ('mm_make_room', 'en', 'money_moments', 'Make room for tomorrow.', 'Consider reviewing your savings goals today.', 'goals', 'supportive', false, false),
  ('mm_a_moment', 'en', 'money_moments', 'A moment for your money.', 'Your financial overview is waiting for you.', 'overview', 'informative', false, false),
  ('mm_new_week', 'en', 'money_moments', 'New week, fresh perspective.', 'Review your finances and prepare for the week ahead.', 'overview', 'supportive', false, false),
  ('mm_know_where', 'en', 'money_moments', 'Know where you stand.', 'Take a look at your latest financial overview.', 'overview', 'informative', false, false),
  ('mm_awareness', 'en', 'money_moments', 'Progress starts with awareness.', 'Understanding your spending is a useful first step.', 'insights', 'supportive', false, false),
  ('mm_money_story', 'rw', 'money_moments', 'Menya aho amafaranga yawe ajya.', 'Fata akanya urebe uko wakoresheje amafaranga yawe.', 'insights', 'intelligent', false, false),
  -- Fold Says (10.1). Only wording that is true without checking data.
  ('fold_hey', 'en', 'fold_says', 'Hey, it''s Fold!', 'Just checking in on you and your finances.', 'overview', 'playful', true, false),
  ('fold_curious', 'en', 'fold_says', 'Fold is curious.', 'Have you checked your spending this week?', 'insights', 'playful', true, false),
  ('fold_evening', 'en', 'fold_says', 'Good evening, from Fold.', 'See how your money did today.', 'overview', 'playful', true, false),
  ('fold_encouragement', 'en', 'fold_says', 'A little encouragement from Fold', 'Small steps can make a meaningful difference.', 'overview', 'supportive', true, false),
  ('fold_weekly', 'en', 'fold_says', 'Fold''s weekly check-in', 'Take a moment to see how your finances are doing.', 'overview', 'playful', true, false);
-- Not seeded as generic campaign copy (they assert a fact that must be
-- verified first, so they belong to event producers, not to a rotation):
-- "Fold has good news / Your monthly financial report is ready",
-- "Fold noticed something", "Fold approves / savings milestone reached",
-- "Fold has something for you / insights are ready",
-- "Fold is celebrating with you / milestone reached".

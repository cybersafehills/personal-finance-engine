-- In-app customer support (docs/in-app-support.md).
--
-- A signed-in customer opens a support request from the app or website, follows
-- its status, and talks to support in a private thread. Staff answer from the
-- Platform Console. This EXTENDS the existing support queue
-- (console_support_tickets / _events, the console audit trail, the console
-- role model); it is not a second support system.
--
-- Shape
--   * console_support_tickets gains source 'in_app' (the WhatsApp source and the
--     staff-logged source are unchanged) plus the columns a customer-owned
--     request needs.
--   * The customer-visible thread lives in its OWN table (support_in_app_messages).
--     Internal notes stay in console_support_ticket_events. Because the two are
--     different tables, no user-facing query can return an internal note: there
--     is no visibility flag to get wrong.
--   * Customers never touch a table. Every customer action is a SECURITY DEFINER
--     function that scopes by auth.uid(); a request that is not yours is
--     reported as not_found (no existence oracle).
--   * Staff access needs ONE new permission, handle_in_app_support, granted only
--     to support_agent and platform_owner. platform_admin (which can see other
--     tickets) deliberately does not get it: a customer's own words are not
--     readable by every administrator by default.
--   * Account erasure removes in-app requests and their messages (trigger on
--     profiles). There is no automatic age-based purge; see the doc.
--   * No attachments. Nothing here stores a file.
--
-- Release gate (fail closed, enforced HERE, not in the app)
--   * support_channel_controls.in_app_support is the authoritative switch and
--     ships OFF. While it is off, every customer function except the export
--     raises support_disabled, staff cannot reply, and no notification is
--     written. The web/mobile SUPPORT_ENABLED flag only controls whether the
--     entry points are shown; it can never open what this switch keeps shut.
--   * Authorisation is separate and unchanged: auth.uid() scoping for
--     customers, console_assert (staff, aal2, permission) for staff.
--   * Retention: support_retention_run (service role). Dry run by default; the
--     real purge needs the retention_purge switch, which ships OFF.

-- ---------------------------------------------------------------------------
-- 1. Ticket table: new source, categories, columns
-- ---------------------------------------------------------------------------
alter table public.console_support_tickets
  drop constraint console_support_tickets_source_check,
  drop constraint console_support_tickets_category_check;

alter table public.console_support_tickets
  add constraint console_support_tickets_source_check
    check (source in ('staff_logged', 'whatsapp', 'in_app')),
  add constraint console_support_tickets_category_check check (category in (
    'account_access', 'subscription_billing', 'payment_issue', 'transaction_import',
    'wallet_configuration', 'application_malfunction', 'security_concern',
    'feature_assistance', 'unsorted', 'privacy_data', 'other')),
  add column client_request_id uuid,
  add column context jsonb,
  add column customer_seen_at timestamptz,
  add column last_customer_message_at timestamptz,
  add column last_staff_reply_at timestamptz,
  add column resolution_summary text
    check (resolution_summary is null or char_length(resolution_summary) <= 2000),
  add column reopen_count integer not null default 0 check (reopen_count >= 0),
  add constraint console_support_tickets_in_app_owner
    check (source <> 'in_app' or customer_id is not null);

create unique index console_support_tickets_client_request
  on public.console_support_tickets (customer_id, client_request_id)
  where source = 'in_app' and client_request_id is not null;
create index console_support_tickets_customer
  on public.console_support_tickets (customer_id, updated_at desc)
  where source = 'in_app';

-- ---------------------------------------------------------------------------
-- 1b. Release switches (all OFF) and retention / hold columns
-- ---------------------------------------------------------------------------
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where contype = 'c' and conrelid = 'public.support_channel_controls'::regclass
      and pg_get_constraintdef(oid) like '%whatsapp_inbound%'
  loop
    execute format('alter table public.support_channel_controls drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.support_channel_controls
  add constraint support_channel_controls_key_check check (key in (
    'whatsapp_inbound', 'whatsapp_outbound', 'whatsapp_autoreply',
    'in_app_support', 'support_push', 'retention_purge'));
insert into public.support_channel_controls (key) values ('in_app_support'), ('support_push'), ('retention_purge')
  on conflict do nothing;

-- final_at: when the request last reached Resolved or Closed. Resolved -> Closed
-- restarts it (the later event wins); any move back to an active status clears it.
alter table public.console_support_tickets
  add column final_at timestamptz,
  add column retention_hold boolean not null default false,
  add column retention_hold_reason text
    check (retention_hold_reason is null or retention_hold_reason in ('dispute', 'legal_hold', 'recordkeeping')),
  add constraint console_support_tickets_hold_reason
    check (not retention_hold or retention_hold_reason is not null);
create index console_support_tickets_retention
  on public.console_support_tickets (final_at)
  where source = 'in_app' and final_at is not null;

create function public.support_track_final_at() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status in ('resolved', 'closed') then
    if tg_op = 'INSERT' or new.status is distinct from old.status then new.final_at := now(); end if;
  else
    new.final_at := null;
  end if;
  return new;
end $$;
create trigger support_track_final_at
  before insert or update of status on public.console_support_tickets
  for each row execute function public.support_track_final_at();
revoke all on function public.support_track_final_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The customer-visible thread
-- ---------------------------------------------------------------------------
create table public.support_in_app_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.console_support_tickets (id) on delete cascade,
  author text not null check (author in ('customer', 'staff')),
  author_user_id uuid,
  kind text not null default 'message' check (kind in ('message', 'resolution')),
  body text not null check (char_length(body) between 1 and 4000),
  client_token uuid not null,
  created_at timestamptz not null default now(),
  unique (ticket_id, client_token)
);
create index support_in_app_messages_ticket on public.support_in_app_messages (ticket_id, created_at);

alter table public.support_in_app_messages enable row level security;
revoke all on public.support_in_app_messages from anon, authenticated, service_role;
grant select, insert on public.support_in_app_messages to service_role;

-- A sent message is never edited. (DELETE stays possible so erasure can cascade.)
create function public.support_in_app_messages_immutable() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'support_in_app_messages are immutable' using errcode = '42501';
end $$;
create trigger support_in_app_messages_immutable
  before update on public.support_in_app_messages
  for each row execute function public.support_in_app_messages_immutable();
revoke all on function public.support_in_app_messages_immutable() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Permission (least privilege)
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'handle_in_app_support'),
  ('support_agent', 'handle_in_app_support'),
  ('platform_owner', 'manage_support_holds')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 4. Erasure: the append-only guard may be lifted for one erasure DELETE
--    only, by a SECURITY DEFINER function that sets a transaction-local flag.
--    Clients cannot run set_config through the API.
-- ---------------------------------------------------------------------------
create or replace function public.console_append_only()
  returns trigger
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if tg_op = 'DELETE'
     and tg_table_name = 'console_support_ticket_events'
     and current_setting('app.support_erasure', true) = 'on' then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;
revoke all on function public.console_append_only() from public;

create function public.support_erase_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('app.support_erasure', 'on', true);
  -- A reset request that points at one of these tickets belongs to the same
  -- person (it cascades with the account anyway) and would block the delete.
  delete from public.mfa_reset_requests
   where ticket_id in (select id from public.console_support_tickets
                        where customer_id = old.id and source = 'in_app');
  delete from public.console_support_tickets
   where customer_id = old.id and source = 'in_app';
  perform set_config('app.support_erasure', 'off', true);
  return old;
end $$;
revoke all on function public.support_erase_user() from public, anon, authenticated;
create trigger support_erase_user
  before delete on public.profiles
  for each row execute function public.support_erase_user();

-- ---------------------------------------------------------------------------
-- 5. Notifications: one generic event. The text never carries message content.
-- ---------------------------------------------------------------------------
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
      ('report.ready',            'A requested statement is ready', true, false, false),
      ('subscription.trial',      'Your trial is ending or has ended', true, false, false),
      ('subscription.billing',    'Your plan, renewal or payment', true, true, false),
      ('insight.forecast_update', 'Forecast & spending insights', true,  false, false),
      ('payment_request.activity', 'Payment request updates', true, false, false),
      ('referral.activity', 'Referral review updates', true, false, false),
      ('support.update', 'Support replies and request updates', true, false, false)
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
      'goal.contribution', 'goal.milestone', 'report.ready', 'subscription.trial', 'subscription.billing',
      'insight.forecast_update',
      'payment_request.activity', 'referral.activity', 'support.update'
    )
    when p_channel = 'email' then p_event_key in (
      'budget.exceeded', 'report.weekly', 'report.monthly', 'subscription.billing'
    )
    else false
  end;
$$;

-- Internal. Never raises: the reply or status change is already recorded and
-- must stay recorded if the notice cannot be written. Fixed copy only.
create function public.support_notify_customer(p_user_id uuid, p_ticket_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_workspace uuid;
begin
  -- Switched off (rollback): nothing is written for anyone.
  if not public.support_in_app_enabled() then return; end if;
  select id into v_workspace from public.workspaces
   where kind = 'personal' and created_by = p_user_id order by created_at, id limit 1;
  if v_workspace is null then return; end if;
  begin
    perform public.enqueue_notification(
      v_workspace, array[p_user_id], null, 'support.update',
      'OneLedger Support',
      'There is an update on your support request. Open the app to read it.',
      'support_request', p_ticket_id, '{}'::jsonb);
    -- Phone push stays withheld until delivery and routing are verified on a
    -- real device (support_push switch). The in-app notice is unaffected.
    if not public.support_channel_enabled('support_push') then
      update public.notifications set push_sent_at = now()
       where user_id = p_user_id and event_key = 'support.update' and resource_id = p_ticket_id
         and channel = 'in_app' and push_sent_at is null and created_at >= now() - interval '1 minute';
    end if;
  exception when others then
    -- Never undo the reply. Surfaced as a WARNING (no content) for the database log.
    raise warning 'support notification failed (%)', sqlstate;
  end;
end $$;
revoke all on function public.support_notify_customer(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Shared helpers (internal)
-- ---------------------------------------------------------------------------
-- The release gate. Missing row, null or anything but true reads as OFF.
create function public.support_in_app_enabled() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select enabled from public.support_channel_controls where key = 'in_app_support'), false)
$$;
revoke all on function public.support_in_app_enabled() from public, anon, authenticated;

create function public.support_caller_handles_in_app() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.console_staff s
    join public.console_role_permissions rp on rp.role = s.role
    where s.user_id = auth.uid() and s.status = 'active'
      and rp.permission = 'handle_in_app_support')
$$;

-- Staff operations that name a ticket id: an in-app request needs the
-- in-app permission, whatever other support permission the caller holds.
create function public.support_in_app_guard(p_id uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.console_support_tickets where id = p_id and source = 'in_app')
     and not public.support_caller_handles_in_app() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
end $$;

-- Text cleaning shared by every writer: trimmed, bounded, no control characters.
create function public.support_clean_text(p_text text, p_min integer, p_max integer, p_error text)
returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare v text := btrim(coalesce(p_text, ''));
begin
  if char_length(v) < p_min or char_length(v) > p_max
     or v ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return v;
end $$;

-- What the customer is told. Escalated is an internal state.
create function public.support_customer_status(p_status text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case p_status
    when 'open' then 'open'
    when 'in_progress' then 'in_progress'
    when 'escalated' then 'in_progress'
    when 'waiting' then 'waiting_for_you'
    when 'resolved' then 'resolved'
    else 'closed' end
$$;

create function public.support_ref(p_no bigint) returns text
language sql immutable set search_path = public, pg_temp as $$
  select 'T-' || lpad(p_no::text, 5, '0')
$$;

revoke all on function public.support_caller_handles_in_app(), public.support_in_app_guard(uuid),
  public.support_clean_text(text, integer, integer, text), public.support_customer_status(text),
  public.support_ref(bigint) from public, anon, authenticated;

-- ===========================================================================
-- 7. CUSTOMER functions (authenticated; every one scopes by auth.uid())
-- ===========================================================================

-- Open a request. Retrying with the same client token returns the same request.
create function public.support_create_request(
  p_client_token uuid, p_category text, p_subject text, p_body text, p_context jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_subject text;
  v_body text;
  v_ctx jsonb := null;
  v_existing public.console_support_tickets;
  v_ticket public.console_support_tickets;
  v_key text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  if p_client_token is null then raise exception 'invalid_token' using errcode = '22023'; end if;
  if p_category is null or p_category not in (
    'account_access', 'subscription_billing', 'payment_issue', 'transaction_import',
    'wallet_configuration', 'application_malfunction', 'security_concern',
    'feature_assistance', 'privacy_data', 'other') then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  v_subject := public.support_clean_text(p_subject, 3, 160, 'invalid_subject');
  v_body := public.support_clean_text(p_body, 5, 4000, 'invalid_body');

  -- Optional, customer-chosen context: three short fields, nothing else.
  if p_context is not null and p_context <> '{}'::jsonb then
    if jsonb_typeof(p_context) <> 'object' then raise exception 'invalid_context' using errcode = '22023'; end if;
    for v_key in select jsonb_object_keys(p_context) loop
      if v_key not in ('platform', 'app_version', 'screen')
         or jsonb_typeof(p_context -> v_key) <> 'string'
         or char_length(p_context ->> v_key) > 40
         or (p_context ->> v_key) !~ '^[A-Za-z0-9 ._/()-]*$' then
        raise exception 'invalid_context' using errcode = '22023';
      end if;
    end loop;
    if p_context ? 'platform' and (p_context ->> 'platform') not in ('ios', 'android', 'web') then
      raise exception 'invalid_context' using errcode = '22023';
    end if;
    v_ctx := p_context;
  end if;

  -- Serialise this customer's submissions so the limits below cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended('support:' || v_uid::text, 0));

  select * into v_existing from public.console_support_tickets
   where customer_id = v_uid and source = 'in_app' and client_request_id = p_client_token;
  if found then
    return jsonb_build_object('id', v_existing.id, 'ref', public.support_ref(v_existing.ticket_no),
      'status', public.support_customer_status(v_existing.status), 'duplicate', true);
  end if;

  -- The same words sent again within ten minutes (a second tap, a second tab).
  select t.* into v_existing from public.console_support_tickets t
    join public.support_in_app_messages m on m.ticket_id = t.id
   where t.customer_id = v_uid and t.source = 'in_app'
     and t.created_at > now() - interval '10 minutes'
     and t.subject = v_subject and m.author = 'customer' and m.body = v_body
   order by t.created_at limit 1;
  if found then
    return jsonb_build_object('id', v_existing.id, 'ref', public.support_ref(v_existing.ticket_no),
      'status', public.support_customer_status(v_existing.status), 'duplicate', true);
  end if;

  if (select count(*) from public.console_support_tickets
       where customer_id = v_uid and source = 'in_app' and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if (select count(*) from public.console_support_tickets
       where customer_id = v_uid and source = 'in_app' and status not in ('resolved', 'closed')) >= 10 then
    raise exception 'too_many_open' using errcode = 'P0001';
  end if;

  insert into public.console_support_tickets
    (subject, category, priority, status, source, customer_id, created_by, client_request_id,
     context, last_customer_message_at, customer_seen_at)
  values
    (v_subject, p_category, case when p_category = 'security_concern' then 'high' else 'normal' end,
     'open', 'in_app', v_uid, v_uid, p_client_token, v_ctx, now(), now())
  returning * into v_ticket;
  insert into public.support_in_app_messages (ticket_id, author, author_user_id, body, client_token)
    values (v_ticket.id, 'customer', v_uid, v_body, p_client_token);
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, to_status)
    values (v_ticket.id, 'created', v_uid, 'customer', 'open');

  return jsonb_build_object('id', v_ticket.id, 'ref', public.support_ref(v_ticket.ticket_no),
    'status', 'open', 'duplicate', false);
end $$;

-- My requests, newest activity first. Only customer-visible fields.
create function public.support_my_requests(p_limit integer default 25, p_before timestamptz default null)
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 50));
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  return jsonb_build_object('rows', coalesce((
    select jsonb_agg(row_to_json(r) order by r.updated_at desc) from (
      select t.id, public.support_ref(t.ticket_no) as ref, t.subject, t.category,
             public.support_customer_status(t.status) as status,
             t.created_at, t.updated_at, t.resolved_at,
             (t.last_staff_reply_at is not null
               and t.last_staff_reply_at > coalesce(t.customer_seen_at, '-infinity'::timestamptz)) as has_unread_reply,
             (t.status = 'waiting') as needs_your_reply,
             (select jsonb_build_object('author', m.author, 'kind', m.kind,
                       'preview', left(m.body, 140), 'at', m.created_at)
                from public.support_in_app_messages m where m.ticket_id = t.id
               order by m.created_at desc, m.id desc limit 1) as latest
        from public.console_support_tickets t
       where t.customer_id = v_uid and t.source = 'in_app'
         and (p_before is null or t.updated_at < p_before)
       order by t.updated_at desc
       limit v_limit) r), '[]'::jsonb));
end $$;

-- One of my requests with its thread. Someone else's id is simply not found.
create function public.support_my_request(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  t public.console_support_tickets;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  select * into t from public.console_support_tickets
   where id = p_id and customer_id = v_uid and source = 'in_app';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'id', t.id, 'ref', public.support_ref(t.ticket_no), 'subject', t.subject, 'category', t.category,
    'status', public.support_customer_status(t.status),
    'created_at', t.created_at, 'updated_at', t.updated_at, 'resolved_at', t.resolved_at,
    'resolution_summary', t.resolution_summary,
    'context', t.context,
    'can_reply', t.status not in ('resolved', 'closed'),
    'can_reopen', (t.status = 'resolved' and t.reopen_count < 3
                   and t.resolved_at > now() - interval '14 days'),
    'reopen_until', case when t.status = 'resolved' then t.resolved_at + interval '14 days' end,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'kind', m.kind,
                                          'body', m.body, 'created_at', m.created_at)
                       order by m.created_at, m.id)
        from public.support_in_app_messages m where m.ticket_id = t.id), '[]'::jsonb));
end $$;

-- "I have read it": clears the unread indicator.
create function public.support_mark_seen(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  update public.console_support_tickets set customer_seen_at = now()
   where id = p_id and customer_id = auth.uid() and source = 'in_app';
end $$;

-- Reply to support. Retrying with the same token stores one message.
create function public.support_reply(p_id uuid, p_client_token uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_body text;
  t public.console_support_tickets;
  v_msg uuid;
  v_to text;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  if p_client_token is null then raise exception 'invalid_token' using errcode = '22023'; end if;
  v_body := public.support_clean_text(p_body, 1, 4000, 'invalid_body');
  select * into t from public.console_support_tickets
   where id = p_id and customer_id = v_uid and source = 'in_app' for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select id into v_msg from public.support_in_app_messages where ticket_id = t.id and client_token = p_client_token;
  if v_msg is not null then
    return jsonb_build_object('id', v_msg, 'status', public.support_customer_status(t.status), 'duplicate', true);
  end if;
  if t.status in ('resolved', 'closed') then raise exception 'request_closed' using errcode = 'P0001'; end if;
  if (select count(*) from public.support_in_app_messages
       where author = 'customer' and author_user_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Not a chat: after eight messages in a row, wait for support to answer.
  if (select count(*) from public.support_in_app_messages
       where ticket_id = t.id and author = 'customer'
         and created_at > coalesce(t.last_staff_reply_at, '-infinity'::timestamptz)) >= 8 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.support_in_app_messages (ticket_id, author, author_user_id, body, client_token)
    values (t.id, 'customer', v_uid, v_body, p_client_token) returning id into v_msg;
  v_to := case when t.status = 'waiting' then 'in_progress' else t.status end;
  update public.console_support_tickets
     set status = v_to, updated_at = now(), last_customer_message_at = now(), customer_seen_at = now()
   where id = t.id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role)
    values (t.id, 'customer_message', v_uid, 'customer');
  if v_to <> t.status then
    insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, from_status, to_status)
      values (t.id, 'status_change', v_uid, 'customer', t.status, v_to);
  end if;
  return jsonb_build_object('id', v_msg, 'status', public.support_customer_status(v_to), 'duplicate', false);
end $$;

-- Reopen a resolved request (once resolved, for 14 days, at most 3 times).
create function public.support_reopen(p_id uuid, p_client_token uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_body text;
  t public.console_support_tickets;
  v_msg uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  if p_client_token is null then raise exception 'invalid_token' using errcode = '22023'; end if;
  v_body := public.support_clean_text(p_body, 1, 4000, 'invalid_body');
  select * into t from public.console_support_tickets
   where id = p_id and customer_id = v_uid and source = 'in_app' for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select id into v_msg from public.support_in_app_messages where ticket_id = t.id and client_token = p_client_token;
  if v_msg is not null then
    return jsonb_build_object('id', v_msg, 'status', public.support_customer_status(t.status), 'duplicate', true);
  end if;
  if t.status <> 'resolved' or t.reopen_count >= 3 or t.resolved_at is null
     or t.resolved_at <= now() - interval '14 days' then
    raise exception 'cannot_reopen' using errcode = 'P0001';
  end if;
  if (select count(*) from public.support_in_app_messages
       where author = 'customer' and author_user_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.support_in_app_messages (ticket_id, author, author_user_id, body, client_token)
    values (t.id, 'customer', v_uid, v_body, p_client_token) returning id into v_msg;
  update public.console_support_tickets
     set status = 'open', resolved_at = null, reopen_count = reopen_count + 1, updated_at = now(),
         last_customer_message_at = now(), customer_seen_at = now()
   where id = t.id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, from_status, to_status)
    values (t.id, 'status_change', v_uid, 'customer', 'resolved', 'open');
  return jsonb_build_object('id', v_msg, 'status', 'open', 'duplicate', false);
end $$;

-- What the customer can export about their own support history.
create function public.support_export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return jsonb_build_object(
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'ref', public.support_ref(t.ticket_no), 'subject', t.subject, 'category', t.category,
        'status', public.support_customer_status(t.status), 'created_at', t.created_at,
        'updated_at', t.updated_at, 'resolved_at', t.resolved_at,
        'resolution_summary', t.resolution_summary, 'context', t.context) order by t.created_at)
        from public.console_support_tickets t where t.customer_id = v_uid and t.source = 'in_app'), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'request_id', m.ticket_id, 'author', m.author, 'kind', m.kind, 'body', m.body,
        'created_at', m.created_at) order by m.created_at, m.id)
        from public.support_in_app_messages m
        join public.console_support_tickets t on t.id = m.ticket_id
       where t.customer_id = v_uid and t.source = 'in_app'), '[]'::jsonb));
end $$;

revoke all on function public.support_create_request(uuid, text, text, text, jsonb),
  public.support_my_requests(integer, timestamptz), public.support_my_request(uuid),
  public.support_mark_seen(uuid), public.support_reply(uuid, uuid, text),
  public.support_reopen(uuid, uuid, text), public.support_export_my_data()
  from public, anon;
grant execute on function public.support_create_request(uuid, text, text, text, jsonb),
  public.support_my_requests(integer, timestamptz), public.support_my_request(uuid),
  public.support_mark_seen(uuid), public.support_reply(uuid, uuid, text),
  public.support_reopen(uuid, uuid, text), public.support_export_my_data()
  to authenticated;

-- ===========================================================================
-- 8. STAFF functions (permission: handle_in_app_support)
-- ===========================================================================

create function public.console_support_in_app_list(
  p_status text default 'active', p_category text default null, p_priority text default null,
  p_awaiting boolean default false, p_search text default null,
  p_limit integer default 25, p_before timestamptz default null
) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.console_assert('handle_in_app_support');
  if p_status is not null and p_status not in
     ('open','in_progress','waiting','escalated','resolved','closed','active') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  if v_q is not null and char_length(v_q) > 60 then raise exception 'invalid_search' using errcode = '22023'; end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                 from (select status, count(*) as n from public.console_support_tickets
                        where source = 'in_app' group by status) c),
    'rows', coalesce((
      select jsonb_agg(row_to_json(t) order by t.updated_at desc) from (
        select k.id, public.support_ref(k.ticket_no) as ref, k.subject, k.category, k.priority, k.status,
               k.created_at, k.updated_at, left(k.customer_id::text, 8) as customer_ref,
               (select u.email from auth.users u where u.id = k.assigned_to) as assignee_email,
               (k.status in ('open', 'in_progress', 'escalated')
                 and k.last_customer_message_at > coalesce(k.last_staff_reply_at, '-infinity'::timestamptz)) as awaiting_staff
          from public.console_support_tickets k
         where k.source = 'in_app'
           and (p_status is null
                or (p_status = 'active' and k.status in ('open', 'in_progress', 'waiting', 'escalated'))
                or k.status = p_status)
           and (p_category is null or k.category = p_category)
           and (p_priority is null or k.priority = p_priority)
           and (not coalesce(p_awaiting, false)
                or (k.status in ('open', 'in_progress', 'escalated')
                    and k.last_customer_message_at > coalesce(k.last_staff_reply_at, '-infinity'::timestamptz)))
           and (v_q is null
                or public.support_ref(k.ticket_no) ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%'
                or k.subject ilike '%' || replace(replace(v_q, '%', ''), '_', '') || '%')
           and (p_before is null or k.updated_at < p_before)
         order by k.updated_at desc
         limit v_limit) t), '[]'::jsonb));
end $$;

-- Read a request: the thread, internal timeline and a deliberately thin view
-- of the account. Every read is audited (references only, never content).
create function public.console_support_in_app_get(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  t public.console_support_tickets;
  u record;
begin
  v_role := public.console_assert('handle_in_app_support');
  select * into t from public.console_support_tickets where id = p_id and source = 'in_app';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select email, created_at, email_confirmed_at into u from auth.users where id = t.customer_id;
  perform public.console_audit_internal(v_role, 'support.in_app_viewed', 'ticket', public.support_ref(t.ticket_no));
  return jsonb_build_object(
    'id', t.id, 'ref', public.support_ref(t.ticket_no), 'subject', t.subject, 'category', t.category,
    'priority', t.priority, 'status', t.status, 'created_at', t.created_at, 'updated_at', t.updated_at,
    'resolved_at', t.resolved_at, 'resolution_summary', t.resolution_summary, 'reopen_count', t.reopen_count,
    'assigned_to', t.assigned_to, 'assignee_email', (select a.email from auth.users a where a.id = t.assigned_to),
    'customer_id', t.customer_id, 'customer_ref', left(t.customer_id::text, 8), 'context', t.context,
    -- Enough to recognise the account, nothing that lets staff act as the customer.
    'account', jsonb_build_object(
      'email_masked', case when u.email is null then null
        else left(u.email, 1) || '***@' || split_part(u.email, '@', 2) end,
      'created_at', u.created_at, 'email_verified', u.email_confirmed_at is not null),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'kind', m.kind, 'body', m.body,
        'created_at', m.created_at,
        'staff_email', case when m.author = 'staff' then (select s.email from auth.users s where s.id = m.author_user_id) end)
        order by m.created_at, m.id)
        from public.support_in_app_messages m where m.ticket_id = t.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'actor_role', e.actor_role,
        -- Staff are named; the customer's own events never carry their email.
        'actor_email', case when e.actor_role <> 'customer'
                            then (select x.email from auth.users x where x.id = e.actor_user_id) end,
        'body', e.body, 'from_status', e.from_status, 'to_status', e.to_status,
        'assignee_email', (select x.email from auth.users x where x.id = e.assignee),
        'created_at', e.created_at) order by e.created_at, e.id)
        from public.console_support_ticket_events e where e.ticket_id = t.id), '[]'::jsonb));
end $$;

-- Reply to the customer. Idempotent per token. next_status: waiting (needs the
-- customer) or in_progress (still working on it).
create function public.console_support_in_app_reply(
  p_id uuid, p_client_token uuid, p_body text, p_next_status text default 'waiting'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_body text;
  t public.console_support_tickets;
  v_msg uuid;
begin
  v_role := public.console_assert('handle_in_app_support');
  -- Switched off: a reply could neither be read nor announced. Resolve/close still work.
  if not public.support_in_app_enabled() then raise exception 'support_disabled' using errcode = 'P0001'; end if;
  if p_client_token is null then raise exception 'invalid_token' using errcode = '22023'; end if;
  if p_next_status not in ('waiting', 'in_progress') then raise exception 'invalid_status' using errcode = '22023'; end if;
  v_body := public.support_clean_text(p_body, 1, 4000, 'invalid_body');
  select * into t from public.console_support_tickets where id = p_id and source = 'in_app' for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select id into v_msg from public.support_in_app_messages where ticket_id = t.id and client_token = p_client_token;
  if v_msg is not null then return jsonb_build_object('id', v_msg, 'duplicate', true); end if;
  if t.status in ('resolved', 'closed') then raise exception 'ticket_closed' using errcode = '22023'; end if;

  insert into public.support_in_app_messages (ticket_id, author, author_user_id, body, client_token)
    values (t.id, 'staff', auth.uid(), v_body, p_client_token) returning id into v_msg;
  update public.console_support_tickets
     set status = p_next_status, updated_at = now(), last_staff_reply_at = now(),
         assigned_to = coalesce(assigned_to, auth.uid())
   where id = t.id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role)
    values (t.id, 'staff_reply', auth.uid(), v_role);
  if p_next_status <> t.status then
    insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, from_status, to_status)
      values (t.id, 'status_change', auth.uid(), v_role, t.status, p_next_status);
  end if;
  perform public.console_audit_internal(v_role, 'support.in_app_reply', 'ticket', public.support_ref(t.ticket_no),
    'success', jsonb_build_object('message_id', v_msg, 'to', p_next_status));
  perform public.support_notify_customer(t.customer_id, t.id);
  return jsonb_build_object('id', v_msg, 'duplicate', false);
end $$;

-- Resolve with a summary the customer will read.
create function public.console_support_in_app_resolve(p_id uuid, p_client_token uuid, p_summary text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_summary text;
  t public.console_support_tickets;
  v_msg uuid;
begin
  v_role := public.console_assert('handle_in_app_support');
  if p_client_token is null then raise exception 'invalid_token' using errcode = '22023'; end if;
  v_summary := public.support_clean_text(p_summary, 10, 2000, 'invalid_summary');
  select * into t from public.console_support_tickets where id = p_id and source = 'in_app' for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select id into v_msg from public.support_in_app_messages where ticket_id = t.id and client_token = p_client_token;
  if v_msg is not null then return jsonb_build_object('id', v_msg, 'duplicate', true); end if;
  if t.status in ('resolved', 'closed') then raise exception 'ticket_closed' using errcode = '22023'; end if;

  insert into public.support_in_app_messages (ticket_id, author, author_user_id, kind, body, client_token)
    values (t.id, 'staff', auth.uid(), 'resolution', v_summary, p_client_token) returning id into v_msg;
  update public.console_support_tickets
     set status = 'resolved', resolved_at = now(), resolution_summary = v_summary, updated_at = now(),
         last_staff_reply_at = now(), assigned_to = coalesce(assigned_to, auth.uid())
   where id = t.id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, from_status, to_status)
    values (t.id, 'status_change', auth.uid(), v_role, t.status, 'resolved');
  perform public.console_audit_internal(v_role, 'support.in_app_resolved', 'ticket', public.support_ref(t.ticket_no),
    'success', jsonb_build_object('from', t.status));
  perform public.support_notify_customer(t.customer_id, t.id);
  return jsonb_build_object('id', v_msg, 'duplicate', false);
end $$;

revoke all on function public.console_support_in_app_list(text, text, text, boolean, text, integer, timestamptz),
  public.console_support_in_app_get(uuid), public.console_support_in_app_reply(uuid, uuid, text, text),
  public.console_support_in_app_resolve(uuid, uuid, text) from public, anon;
grant execute on function public.console_support_in_app_list(text, text, text, boolean, text, integer, timestamptz),
  public.console_support_in_app_get(uuid), public.console_support_in_app_reply(uuid, uuid, text, text),
  public.console_support_in_app_resolve(uuid, uuid, text) to authenticated;

-- ===========================================================================
-- 9. Existing ticket functions: in-app requests stay behind the new permission.
--    Bodies are the 20270123000000 / 20270213000000 versions plus the guard.
-- ===========================================================================

-- The general queue no longer lists in-app requests (they have their own queue).
create or replace function public.console_support_list(
  p_status text default null, p_limit integer default 25, p_before timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public stable as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
begin
  perform public.console_assert('manage_support_tickets');
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                 from (select status, count(*) as n from public.console_support_tickets
                        where source <> 'in_app' group by status) c),
    'rows', coalesce((
      select jsonb_agg(row_to_json(t) order by t.updated_at desc)
      from (
        select k.id, 'T-' || lpad(k.ticket_no::text, 5, '0') as ref, k.subject,
               k.category, k.priority, k.status, k.source, k.created_at, k.updated_at,
               case when k.customer_id is null then null else left(k.customer_id::text, 8) end as customer_ref,
               (select u.email from auth.users u where u.id = k.assigned_to) as assignee_email,
               exists (select 1 from public.support_conversations c
                        where c.ticket_id = k.id and c.state = 'open' and c.last_inbound_at is not null
                          and (c.last_outbound_at is null or c.last_inbound_at > c.last_outbound_at)) as awaiting_staff
          from public.console_support_tickets k
         where k.source <> 'in_app'
           and (p_status is null
                or (p_status = 'active' and k.status in ('open', 'in_progress', 'waiting', 'escalated'))
                or k.status = p_status)
           and (p_before is null or k.updated_at < p_before)
         order by k.updated_at desc
         limit v_limit
      ) t
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.console_support_get(p_id uuid)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
declare
  v jsonb;
begin
  perform public.console_assert('manage_support_tickets');
  perform public.support_in_app_guard(p_id);
  select jsonb_build_object(
    'id', k.id, 'ref', 'T-' || lpad(k.ticket_no::text, 5, '0'),
    'subject', k.subject, 'category', k.category, 'priority', k.priority,
    'status', k.status, 'source', k.source,
    'customer_id', k.customer_id,
    'customer_ref', case when k.customer_id is null then null else left(k.customer_id::text, 8) end,
    'assigned_to', k.assigned_to,
    'assignee_email', (select u.email from auth.users u where u.id = k.assigned_to),
    'created_at', k.created_at, 'updated_at', k.updated_at, 'resolved_at', k.resolved_at,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'actor_role', e.actor_role,
        'actor_email', (select u.email from auth.users u where u.id = e.actor_user_id),
        'body', e.body, 'from_status', e.from_status, 'to_status', e.to_status,
        'assignee_email', (select u.email from auth.users u where u.id = e.assignee),
        'created_at', e.created_at) order by e.created_at, e.id)
      from public.console_support_ticket_events e where e.ticket_id = k.id), '[]'::jsonb)
  ) into v
  from public.console_support_tickets k where k.id = p_id;
  if v is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return v;
end;
$$;

create or replace function public.console_support_add_note(p_id uuid, p_body text)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_no bigint;
begin
  v_role := public.console_assert('manage_support_tickets');
  perform public.support_in_app_guard(p_id);
  if p_body is null or char_length(btrim(p_body)) = 0 then
    raise exception 'empty_note' using errcode = '22023';
  end if;
  select ticket_no into v_no from public.console_support_tickets where id = p_id for update;
  if v_no is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, body)
    values (p_id, 'note', auth.uid(), v_role, btrim(p_body));
  update public.console_support_tickets set updated_at = now() where id = p_id;
  perform public.console_audit_internal(v_role, 'support.note_added', 'ticket', 'T-' || lpad(v_no::text, 5, '0'));
end;
$$;

create or replace function public.console_support_set_status(p_id uuid, p_status text, p_note text default null)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_cur text;
  v_no bigint;
  v_src text;
  v_ok boolean;
begin
  v_role := public.console_assert('manage_support_tickets');
  perform public.support_in_app_guard(p_id);
  if p_status not in ('open','in_progress','waiting','escalated','resolved','closed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  select status, ticket_no, source into v_cur, v_no, v_src
    from public.console_support_tickets where id = p_id for update;
  if v_cur is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_cur = p_status then return v_cur; end if;  -- idempotent
  -- An in-app request is resolved with a summary the customer reads.
  if v_src = 'in_app' and p_status = 'resolved' then
    raise exception 'use_resolve' using errcode = '22023';
  end if;
  v_ok := case v_cur
    when 'open'        then p_status in ('in_progress','waiting','escalated','resolved','closed')
    when 'in_progress' then p_status in ('waiting','escalated','resolved','closed','open')
    when 'waiting'     then p_status in ('in_progress','escalated','resolved','closed','open')
    when 'escalated'   then p_status in ('in_progress','resolved','closed')
    when 'resolved'    then p_status in ('closed','open')
    when 'closed'      then p_status in ('open')
    else false end;
  if not v_ok then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if p_status in ('escalated','resolved') and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'note_required' using errcode = '22023';
  end if;
  update public.console_support_tickets
     set status = p_status, updated_at = now(),
         resolved_at = case when p_status in ('resolved','closed') then coalesce(resolved_at, now()) else null end
   where id = p_id;
  insert into public.console_support_ticket_events
    (ticket_id, kind, actor_user_id, actor_role, body, from_status, to_status)
    values (p_id, 'status_change', auth.uid(), v_role, nullif(btrim(p_note), ''), v_cur, p_status);
  perform public.console_audit_internal(v_role,
    case when p_status = 'escalated' then 'support.ticket_escalated' else 'support.status_changed' end,
    'ticket', 'T-' || lpad(v_no::text, 5, '0'), 'success',
    jsonb_build_object('from', v_cur, 'to', p_status));
  return p_status;
end;
$$;

create or replace function public.console_support_assign(p_id uuid, p_assignee uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_no bigint;
  v_src text;
begin
  v_role := public.console_assert('manage_support_tickets');
  perform public.support_in_app_guard(p_id);
  select ticket_no, source into v_no, v_src from public.console_support_tickets where id = p_id for update;
  if v_no is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_assignee is not null and not exists (
    select 1 from public.console_staff s
    join public.console_role_permissions rp on rp.role = s.role
    where s.user_id = p_assignee and s.status = 'active'
      and rp.permission = case when v_src = 'in_app' then 'handle_in_app_support' else 'manage_support_tickets' end) then
    raise exception 'invalid_assignee' using errcode = '22023';
  end if;
  update public.console_support_tickets set assigned_to = p_assignee, updated_at = now() where id = p_id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role, assignee)
    values (p_id, 'assignment', auth.uid(), v_role, p_assignee);
  perform public.console_audit_internal(v_role, 'support.assigned', 'ticket', 'T-' || lpad(v_no::text, 5, '0'));
end;
$$;

-- Assignee picker for in-app requests (only people who may handle them).
create function public.console_support_in_app_assignees() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public.console_assert('handle_in_app_support');
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'email', u.email, 'role', s.role) order by u.email)
      from public.console_staff s join auth.users u on u.id = s.user_id
     where s.status = 'active' and exists (
       select 1 from public.console_role_permissions rp
        where rp.role = s.role and rp.permission = 'handle_in_app_support')), '[]'::jsonb);
end $$;
revoke all on function public.console_support_in_app_assignees() from public, anon;
grant execute on function public.console_support_in_app_assignees() to authenticated;

-- ===========================================================================
-- 10. Retention: 90 days after the latest Resolved/Closed (proposed default).
--     Dry run by default. The real purge needs the retention_purge switch.
-- ===========================================================================
create function public.support_retention_run(
  p_dry_run boolean default true, p_limit integer default 200, p_days integer default 90
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cutoff timestamptz;
  v_ids uuid[];
  v_tickets integer := 0;
  v_messages integer := 0;
  v_notices integer := 0;
  v_total integer := 0;
begin
  if p_days is null or p_days < 30 then raise exception 'invalid_days' using errcode = '22023'; end if;
  p_limit := greatest(1, least(coalesce(p_limit, 200), 1000));
  v_cutoff := now() - make_interval(days => p_days);

  if p_dry_run then
    return jsonb_build_object('dry_run', true, 'days', p_days, 'cutoff', v_cutoff,
      'eligible_tickets', (select count(*) from public.console_support_tickets t
         where t.source = 'in_app' and t.status in ('resolved', 'closed') and t.final_at <= v_cutoff
           and not t.retention_hold
           and not exists (select 1 from public.mfa_reset_requests r where r.ticket_id = t.id)),
      'eligible_messages', (select count(*) from public.support_in_app_messages m
         join public.console_support_tickets t on t.id = m.ticket_id
         where t.source = 'in_app' and t.status in ('resolved', 'closed') and t.final_at <= v_cutoff
           and not t.retention_hold
           and not exists (select 1 from public.mfa_reset_requests r where r.ticket_id = t.id)),
      'held_past_cutoff', (select count(*) from public.console_support_tickets t
         where t.source = 'in_app' and t.status in ('resolved', 'closed') and t.final_at <= v_cutoff and t.retention_hold),
      'blocked_by_account_recovery_record', (select count(*) from public.console_support_tickets t
         where t.source = 'in_app' and t.status in ('resolved', 'closed') and t.final_at <= v_cutoff
           and exists (select 1 from public.mfa_reset_requests r where r.ticket_id = t.id)),
      'oldest_final_at', (select min(final_at) from public.console_support_tickets
         where source = 'in_app' and status in ('resolved', 'closed')));
  end if;

  if not public.support_channel_enabled('retention_purge') then
    raise exception 'purge_disabled' using errcode = '55000';
  end if;

  loop
    -- Lock first, re-check under the lock: a request reopened or put on hold
    -- while the job runs is skipped, never deleted.
    select coalesce(array_agg(id), '{}') into v_ids from (
      select t.id from public.console_support_tickets t
       where t.source = 'in_app' and t.status in ('resolved', 'closed') and t.final_at <= v_cutoff
         and not t.retention_hold
         and not exists (select 1 from public.mfa_reset_requests r where r.ticket_id = t.id)
       order by t.final_at
       limit least(p_limit - v_total, 100)
       for update skip locked) x;
    exit when coalesce(array_length(v_ids, 1), 0) = 0;

    perform set_config('app.support_erasure', 'on', true);
    select count(*) into v_notices from public.notifications
     where resource_type = 'support_request' and resource_id = any (v_ids);
    delete from public.notifications where resource_type = 'support_request' and resource_id = any (v_ids);
    select count(*) into v_messages from public.support_in_app_messages where ticket_id = any (v_ids);
    delete from public.console_support_tickets where id = any (v_ids);
    perform set_config('app.support_erasure', 'off', true);
    v_tickets := v_tickets + array_length(v_ids, 1);
    v_total := v_total + array_length(v_ids, 1);
    exit when v_total >= p_limit;
  end loop;

  -- One audit row per run: counts only, no references, no content.
  insert into public.console_audit_events (actor_role, action, target_type, target_id, outcome, metadata)
  values ('system', 'support.retention_purge', 'support_retention', 'run', 'success',
          jsonb_build_object('tickets', v_tickets, 'days', p_days));
  return jsonb_build_object('dry_run', false, 'days', p_days, 'deleted_tickets', v_tickets);
end $$;
revoke all on function public.support_retention_run(boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.support_retention_run(boolean, integer, integer) to service_role;

-- Hold / release a request (dispute, legal hold, recordkeeping). Owner only, audited.
create function public.console_support_hold_set(p_id uuid, p_hold boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_no bigint;
begin
  v_role := public.console_assert('manage_support_holds');
  if p_hold and (p_reason is null or p_reason not in ('dispute', 'legal_hold', 'recordkeeping')) then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  update public.console_support_tickets
     set retention_hold = p_hold, retention_hold_reason = case when p_hold then p_reason end
   where id = p_id and source = 'in_app' returning ticket_no into v_no;
  if v_no is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role,
    case when p_hold then 'support.hold_placed' else 'support.hold_released' end,
    'ticket', public.support_ref(v_no), 'success', jsonb_build_object('reason', p_reason));
end $$;
revoke all on function public.console_support_hold_set(uuid, boolean, text) from public, anon;
grant execute on function public.console_support_hold_set(uuid, boolean, text) to authenticated;

-- The release switches are owner-only (the existing WhatsApp switches keep
-- their current owner-or-admin rule). Same body as 20270213000000 plus the rule.
create or replace function public.console_support_channel_set(p_key text, p_enabled boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text;
begin
  v_role := public.console_assert('manage_support_channels');
  if p_key in ('in_app_support', 'support_push', 'retention_purge') and v_role <> 'platform_owner' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  update public.support_channel_controls set enabled = p_enabled, updated_by = auth.uid(), updated_at = now() where key = p_key;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'support.channel.set', 'support_channel', p_key, 'success',
    jsonb_build_object('enabled', p_enabled));
  return case when p_enabled then 'enabled' else 'disabled' end;
end $$;

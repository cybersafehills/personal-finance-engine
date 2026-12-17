-- WhatsApp support: logic and structure only (see docs/platform-console/whatsapp-support-design.md).
--
-- This migration ships DARK. It configures no provider, stores no secret and adds no webhook.
-- All three channel switches are off, and while 'whatsapp_inbound' is off the ingest function
-- writes nothing at all. A future webhook/sender (Edge Function, any provider) only needs to call
-- the service_role functions below; the console already reads and replies through the RPCs.
--
-- Contract for the future provider adapter (service_role only):
--   support_whatsapp_ingest(external_id, profile_name, provider_message_id, kind, body, media_ref, media_mime)
--   support_whatsapp_status(provider_message_id, status, failure_code)       -- forward-only
--   support_outbox_claim(limit) / support_outbox_complete(...) / support_outbox_fail(...)
-- Customers never call these. Message text is never copied into audit metadata.

-- ---------------------------------------------------------------------------
-- Existing ticket tables: allow the new source, event kinds and an 'unsorted' category
-- ---------------------------------------------------------------------------
do $$
declare c record;
begin
  for c in
    select conrelid::regclass as t, conname from pg_constraint
    where contype = 'c' and conrelid in ('public.console_support_tickets'::regclass, 'public.console_support_ticket_events'::regclass)
      and (pg_get_constraintdef(oid) like '%source = %' or pg_get_constraintdef(oid) like '%''staff_logged''%'
           or pg_get_constraintdef(oid) like '%''feature_assistance''%' or pg_get_constraintdef(oid) like '%''assignment''%')
  loop
    execute format('alter table %s drop constraint %I', c.t, c.conname);
  end loop;
end $$;
alter table public.console_support_tickets
  add constraint console_support_tickets_source_check check (source in ('staff_logged', 'whatsapp')),
  add constraint console_support_tickets_category_check check (category in (
    'account_access', 'subscription_billing', 'payment_issue', 'transaction_import',
    'wallet_configuration', 'application_malfunction', 'security_concern', 'feature_assistance', 'unsorted'));
alter table public.console_support_ticket_events
  add constraint console_support_ticket_events_kind_check
  check (kind in ('created', 'note', 'status_change', 'assignment', 'customer_message', 'staff_reply'));

-- ---------------------------------------------------------------------------
-- Channel switches (all off)
-- ---------------------------------------------------------------------------
create table public.support_channel_controls (
  key text primary key check (key in ('whatsapp_inbound', 'whatsapp_outbound', 'whatsapp_autoreply')),
  enabled boolean not null default false,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into public.support_channel_controls (key) values ('whatsapp_inbound'), ('whatsapp_outbound'), ('whatsapp_autoreply');

-- ---------------------------------------------------------------------------
-- Contacts, conversations, messages
-- ---------------------------------------------------------------------------
create table public.support_contacts (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'whatsapp' check (channel = 'whatsapp'),
  external_id text not null check (external_id ~ '^[0-9]{8,15}$'),
  profile_name text check (profile_name is null or char_length(profile_name) <= 120),
  linked_user_id uuid references public.profiles (id) on delete set null,
  blocked boolean not null default false,
  first_seen timestamptz not null default now(),
  last_inbound_at timestamptz,
  unique (channel, external_id)
);

create table public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.support_contacts (id) on delete cascade,
  ticket_id uuid not null references public.console_support_tickets (id) on delete cascade,
  state text not null default 'open' check (state in ('open', 'closed')),
  window_expires_at timestamptz,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  unread_inbound integer not null default 0 check (unread_inbound >= 0),
  created_at timestamptz not null default now()
);
create unique index support_one_open_conversation on public.support_conversations (contact_id) where state = 'open';
create index support_conversations_ticket on public.support_conversations (ticket_id);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out', 'system')),
  provider_message_id text check (provider_message_id is null or char_length(provider_message_id) between 1 and 200),
  kind text not null check (kind in ('text', 'image', 'document', 'template', 'unsupported')),
  body text check (body is null or char_length(body) <= 4096),
  media_ref text,
  media_mime text,
  sensitive boolean not null default false,
  status text not null check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  failure_code text,
  sent_by uuid,
  client_token text check (client_token is null or char_length(client_token) <= 80),
  created_at timestamptz not null default now()
);
create unique index support_messages_provider_id on public.support_messages (provider_message_id) where provider_message_id is not null;
create unique index support_messages_client_token on public.support_messages (conversation_id, client_token) where client_token is not null;
create index support_messages_conversation on public.support_messages (conversation_id, created_at);

-- Immutable log: only delivery state (status, failure_code, provider id) may change, only forward.
create function public.support_messages_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  rank_old int; rank_new int;
begin
  if tg_op = 'DELETE' then raise exception 'support_messages_immutable' using errcode = '42501'; end if;
  if (new.id, new.conversation_id, new.direction, new.kind, new.body, new.media_ref, new.media_mime,
      new.sensitive, new.sent_by, new.client_token, new.created_at)
     is distinct from
     (old.id, old.conversation_id, old.direction, old.kind, old.body, old.media_ref, old.media_mime,
      old.sensitive, old.sent_by, old.client_token, old.created_at) then
    raise exception 'support_messages_immutable' using errcode = '42501';
  end if;
  rank_old := array_position(array['received','queued','sent','delivered','read'], old.status);
  rank_new := array_position(array['received','queued','sent','delivered','read'], new.status);
  if old.status = 'failed' and new.status <> 'failed' then raise exception 'status_backwards' using errcode = '22023'; end if;
  if rank_old is not null and rank_new is not null and rank_new < rank_old then
    raise exception 'status_backwards' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger support_messages_guard before update or delete on public.support_messages
  for each row execute function public.support_messages_guard();

create table public.support_whatsapp_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index support_links_hash on public.support_whatsapp_links (code_hash) where used_at is null;

create table public.support_outbox (
  message_id uuid primary key references public.support_messages (id) on delete cascade,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_error text
);

create table public.support_templates (
  name text not null,
  language text not null,
  body text not null check (char_length(body) <= 1024),
  approval_state text not null default 'draft' check (approval_state in ('draft', 'submitted', 'approved', 'rejected')),
  primary key (name, language)
);
-- Placeholders only. Wording and provider approval are settled when the channel is configured.
insert into public.support_templates (name, language, body) values
  ('ticket_reply_notice', 'en', 'We replied to your support ticket {{ref}}. Reply to this message to continue.'),
  ('ticket_resolved_notice', 'en', 'Your support ticket {{ref}} has been resolved. Reply if you still need help.');

alter table public.support_channel_controls enable row level security;
alter table public.support_contacts enable row level security;
alter table public.support_conversations enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_whatsapp_links enable row level security;
alter table public.support_outbox enable row level security;
alter table public.support_templates enable row level security;
revoke all on public.support_channel_controls, public.support_contacts, public.support_conversations,
  public.support_messages, public.support_whatsapp_links, public.support_outbox, public.support_templates
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
insert into public.console_role_permissions (role, permission) values
  ('platform_owner', 'view_support_messages'), ('platform_admin', 'view_support_messages'), ('support_agent', 'view_support_messages'),
  ('platform_owner', 'reply_support_conversations'), ('platform_admin', 'reply_support_conversations'), ('support_agent', 'reply_support_conversations'),
  ('platform_owner', 'manage_support_channels'), ('platform_admin', 'manage_support_channels')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------------
create function public.support_channel_enabled(p_key text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select enabled from public.support_channel_controls where key = p_key), false)
$$;

-- Flags (never deletes) text that looks like a secret. False positives are fine: staff see a
-- warning and a click-to-reveal, nothing is lost.
create function public.support_looks_sensitive(p_text text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select p_text is not null and (
    p_text ~* '\m(pin|pass(word|code)?|cvv|otp)\M\W+(is\W+)?[0-9a-z]{4,}'
    or regexp_replace(p_text, '[\s-]', '', 'g') ~ '[0-9]{13,19}'
  )
$$;

create function public.support_mask_number(p_external_id text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select '+' || left(p_external_id, 3) || ' ' || substr(p_external_id, 4, 2) || '•• •••' || right(p_external_id, 3)
$$;

revoke all on function public.support_channel_enabled(text), public.support_looks_sensitive(text),
  public.support_mask_number(text), public.support_messages_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Customer: one-time code that proves control of an account (customers call this from the app)
-- ---------------------------------------------------------------------------
create function public.support_link_code_issue() returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text;
  v_chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  i int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.support_channel_enabled('whatsapp_inbound') then raise exception 'channel_unavailable' using errcode = '55000'; end if;
  if (select count(*) from public.support_whatsapp_links where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  v_code := 'OL-';
  -- gen_random_uuid() is a CSPRNG; each of its bytes picks one character.
  v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  for i in 0..5 loop v_code := v_code || substr(v_chars, 1 + (get_byte(v_bytes, i) % length(v_chars)), 1); end loop;
  insert into public.support_whatsapp_links (user_id, code_hash, expires_at)
    values (auth.uid(), encode(sha256(convert_to(v_code, 'utf8')), 'hex'), now() + interval '15 minutes');
  return v_code;
end $$;
revoke all on function public.support_link_code_issue() from public, anon;
grant execute on function public.support_link_code_issue() to authenticated;

-- ---------------------------------------------------------------------------
-- Provider adapter (service_role): inbound message
-- ---------------------------------------------------------------------------
create function public.support_whatsapp_ingest(
  p_external_id text,
  p_profile_name text,
  p_provider_message_id text,
  p_kind text,
  p_body text,
  p_media_ref text default null,
  p_media_mime text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_contact public.support_contacts;
  v_conv public.support_conversations;
  v_ticket public.console_support_tickets;
  v_msg uuid;
  v_linked boolean := false;
  v_conflict boolean := false;
  v_body text := p_body;
  v_link public.support_whatsapp_links;
  v_first_of_turn boolean;
  v_ref text;
  v_new boolean := false;
begin
  if not public.support_channel_enabled('whatsapp_inbound') then return jsonb_build_object('outcome', 'disabled'); end if;
  if p_kind not in ('text', 'image', 'document', 'unsupported') then raise exception 'invalid_kind' using errcode = '22023'; end if;
  if exists (select 1 from public.support_messages where provider_message_id = p_provider_message_id) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  insert into public.support_contacts (external_id, profile_name) values (p_external_id, left(p_profile_name, 120))
    on conflict (channel, external_id) do update set profile_name = coalesce(excluded.profile_name, public.support_contacts.profile_name)
    returning * into v_contact;
  if v_contact.blocked then return jsonb_build_object('outcome', 'blocked'); end if;

  -- Flood guard: stored nothing beyond the contact row.
  if (select count(*) from public.support_messages m join public.support_conversations c on c.id = m.conversation_id
       where c.contact_id = v_contact.id and m.direction = 'in' and m.created_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('outcome', 'rate_limited');
  end if;

  -- Identity by proof: a valid one-time code links this number to the account that issued it.
  if p_kind = 'text' and p_body ~* '^\s*OL-[A-Z0-9]{6}\s*$' then
    select * into v_link from public.support_whatsapp_links
      where code_hash = encode(sha256(convert_to(upper(btrim(p_body)), 'utf8')), 'hex')
        and used_at is null and expires_at > now() for update;
    if found then
      update public.support_whatsapp_links set used_at = now() where id = v_link.id;
      if v_contact.linked_user_id is null then
        update public.support_contacts set linked_user_id = v_link.user_id where id = v_contact.id returning * into v_contact;
        v_linked := true;
      elsif v_contact.linked_user_id <> v_link.user_id then
        v_conflict := true;  -- never silently re-link; staff are told on the ticket
      end if;
      v_body := '(account link code)';
    end if;
  end if;

  select * into v_conv from public.support_conversations where contact_id = v_contact.id and state = 'open' for update;
  if found then
    select * into v_ticket from public.console_support_tickets where id = v_conv.ticket_id for update;
    if v_ticket.status = 'closed' or (v_ticket.status = 'resolved' and v_ticket.resolved_at < now() - interval '7 days') then
      update public.support_conversations set state = 'closed' where id = v_conv.id;
      v_conv := null;
    end if;
  end if;

  if v_conv.id is null then
    insert into public.console_support_tickets (subject, category, priority, source, customer_id)
      values (case when char_length(btrim(coalesce(left(v_body, 80), ''))) >= 3 then btrim(left(v_body, 80)) else 'WhatsApp message' end,
              'unsorted', 'normal', 'whatsapp', v_contact.linked_user_id)
      returning * into v_ticket;
    insert into public.support_conversations (contact_id, ticket_id) values (v_contact.id, v_ticket.id) returning * into v_conv;
    insert into public.console_support_ticket_events (ticket_id, kind, actor_role, body)
      values (v_ticket.id, 'created', 'system', 'Started by a WhatsApp message');
    v_new := true;
  else
    if v_ticket.status = 'resolved' then
      update public.console_support_tickets set status = 'open', resolved_at = null where id = v_ticket.id;
      insert into public.console_support_ticket_events (ticket_id, kind, actor_role, body, from_status, to_status)
        values (v_ticket.id, 'status_change', 'system', 'Reopened by a customer message', 'resolved', 'open');
    elsif v_ticket.status = 'waiting' then
      update public.console_support_tickets set status = 'open' where id = v_ticket.id;
      insert into public.console_support_ticket_events (ticket_id, kind, actor_role, body, from_status, to_status)
        values (v_ticket.id, 'status_change', 'system', 'Customer replied', 'waiting', 'open');
    end if;
  end if;

  if v_linked and v_ticket.customer_id is null then
    update public.console_support_tickets set customer_id = v_contact.linked_user_id where id = v_ticket.id;
    insert into public.console_support_ticket_events (ticket_id, kind, actor_role, body)
      values (v_ticket.id, 'note', 'system', 'WhatsApp number verified as this customer by an in-app code');
  end if;
  if v_conflict then
    insert into public.console_support_ticket_events (ticket_id, kind, actor_role, body)
      values (v_ticket.id, 'note', 'system', 'A link code from a different customer was sent from a number already linked to another customer. Not re-linked; review before discussing any account.');
  end if;

  insert into public.support_messages (conversation_id, direction, provider_message_id, kind, body, media_ref, media_mime, sensitive, status)
    values (v_conv.id, 'in', p_provider_message_id, p_kind, v_body, p_media_ref, p_media_mime,
            public.support_looks_sensitive(v_body), 'received')
    returning id into v_msg;

  v_first_of_turn := v_conv.last_inbound_at is null or (v_conv.last_outbound_at is not null and v_conv.last_outbound_at > v_conv.last_inbound_at);
  update public.support_conversations
     set last_inbound_at = now(), window_expires_at = now() + interval '24 hours', unread_inbound = unread_inbound + 1
   where id = v_conv.id;
  update public.support_contacts set last_inbound_at = now() where id = v_contact.id;
  update public.console_support_tickets set updated_at = now() where id = v_ticket.id;
  if v_first_of_turn and not v_new then
    insert into public.console_support_ticket_events (ticket_id, kind, actor_role) values (v_ticket.id, 'customer_message', 'system');
  end if;

  -- Optional one-time acknowledgement, queued like any other outbound message.
  if public.support_channel_enabled('whatsapp_autoreply') and public.support_channel_enabled('whatsapp_outbound')
     and not exists (select 1 from public.support_messages where conversation_id = v_conv.id and direction = 'system') then
    v_ref := 'T-' || lpad(v_ticket.ticket_no::text, 5, '0');
    with m as (
      insert into public.support_messages (conversation_id, direction, kind, body, status)
        values (v_conv.id, 'system', 'text', 'Thanks, we received your message (ticket ' || v_ref || '). A member of our team will reply as soon as possible.', 'queued')
        returning id)
    insert into public.support_outbox (message_id) select id from m;
  end if;

  return jsonb_build_object('outcome', 'stored', 'ticket_id', v_ticket.id, 'conversation_id', v_conv.id,
                            'new_ticket', v_new, 'linked', v_linked, 'link_conflict', v_conflict);
end $$;

-- ---------------------------------------------------------------------------
-- Provider adapter (service_role): delivery status, forward only
-- ---------------------------------------------------------------------------
create function public.support_whatsapp_status(p_provider_message_id text, p_status text, p_failure_code text default null)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cur text;
begin
  if p_status not in ('sent', 'delivered', 'read', 'failed') then raise exception 'invalid_status' using errcode = '22023'; end if;
  select status into v_cur from public.support_messages where provider_message_id = p_provider_message_id and direction <> 'in' for update;
  if v_cur is null then return 'unknown'; end if;
  if v_cur = 'failed' or array_position(array['received','queued','sent','delivered','read'], v_cur) >= array_position(array['received','queued','sent','delivered','read'], p_status)
     and p_status <> 'failed' then
    return 'ignored';  -- out-of-order or repeated
  end if;
  update public.support_messages set status = p_status, failure_code = case when p_status = 'failed' then left(p_failure_code, 80) else failure_code end
    where provider_message_id = p_provider_message_id;
  return 'applied';
end $$;

-- ---------------------------------------------------------------------------
-- Provider adapter (service_role): outbox
-- ---------------------------------------------------------------------------
create function public.support_outbox_claim(p_limit integer default 10) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows jsonb;
begin
  if not public.support_channel_enabled('whatsapp_outbound') then return '[]'::jsonb; end if;
  with c as (
    select o.message_id from public.support_outbox o
     where o.next_attempt_at <= now() and (o.claimed_at is null or o.claimed_at < now() - interval '5 minutes')
     order by o.next_attempt_at limit greatest(1, least(p_limit, 50))
     for update skip locked),
  u as (
    update public.support_outbox o set claimed_at = now(), attempts = attempts + 1
      from c where o.message_id = c.message_id returning o.message_id, o.attempts)
  select coalesce(jsonb_agg(jsonb_build_object('message_id', m.id, 'external_id', ct.external_id, 'kind', m.kind,
           'body', m.body, 'attempts', u.attempts)), '[]'::jsonb)
    into v_rows
    from u join public.support_messages m on m.id = u.message_id
    join public.support_conversations cv on cv.id = m.conversation_id
    join public.support_contacts ct on ct.id = cv.contact_id;
  return v_rows;
end $$;

create function public.support_outbox_complete(p_message_id uuid, p_provider_message_id text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.support_messages set provider_message_id = p_provider_message_id,
         status = case when status = 'queued' then 'sent' else status end
   where id = p_message_id and direction <> 'in';
  delete from public.support_outbox where message_id = p_message_id;
end $$;

create function public.support_outbox_fail(p_message_id uuid, p_error text, p_retry boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_attempts int;
begin
  select attempts into v_attempts from public.support_outbox where message_id = p_message_id for update;
  if v_attempts is null then return; end if;
  if p_retry and v_attempts < 5 then
    update public.support_outbox set claimed_at = null, last_error = left(p_error, 200),
           next_attempt_at = now() + make_interval(mins => power(2, v_attempts)::int) where message_id = p_message_id;
  else
    update public.support_messages set status = 'failed', failure_code = left(coalesce(p_error, 'send_failed'), 80) where id = p_message_id;
    delete from public.support_outbox where message_id = p_message_id;
  end if;
end $$;

revoke all on function public.support_whatsapp_ingest(text, text, text, text, text, text, text),
  public.support_whatsapp_status(text, text, text), public.support_outbox_claim(integer),
  public.support_outbox_complete(uuid, text), public.support_outbox_fail(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.support_whatsapp_ingest(text, text, text, text, text, text, text),
  public.support_whatsapp_status(text, text, text), public.support_outbox_claim(integer),
  public.support_outbox_complete(uuid, text), public.support_outbox_fail(uuid, text, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- Console: read a ticket's conversation (marks it read, audited)
-- ---------------------------------------------------------------------------
create function public.console_support_conversation_get(p_ticket_id uuid, p_reveal boolean default false)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_conv public.support_conversations;
  v_contact public.support_contacts;
  v_no bigint;
  v_msgs jsonb;
begin
  v_role := public.console_assert('view_support_messages');
  select * into v_conv from public.support_conversations where ticket_id = p_ticket_id order by created_at desc limit 1;
  if not found then return null; end if;
  select * into v_contact from public.support_contacts where id = v_conv.contact_id;
  select ticket_no into v_no from public.console_support_tickets where id = p_ticket_id;

  select coalesce(jsonb_agg(x order by x.created_at), '[]'::jsonb) into v_msgs from (
    select m.id, m.direction, m.kind, m.status, m.failure_code, m.created_at, m.sensitive,
           (m.media_ref is not null) as has_media, m.media_mime,
           case when m.sensitive and not p_reveal then null else m.body end as body,
           (select u.email from auth.users u where u.id = m.sent_by) as sent_by_email
      from public.support_messages m where m.conversation_id = v_conv.id
      order by m.created_at desc limit 200) x;

  if v_conv.unread_inbound > 0 then
    update public.support_conversations set unread_inbound = 0 where id = v_conv.id;
  end if;
  perform public.console_audit_internal(v_role,
    case when p_reveal then 'support.whatsapp.sensitive_revealed' else 'support.whatsapp.viewed' end,
    'ticket', 'T-' || lpad(v_no::text, 5, '0'), 'success', jsonb_build_object('messages', jsonb_array_length(v_msgs)));

  return jsonb_build_object(
    'conversation_id', v_conv.id, 'state', v_conv.state,
    'number_masked', public.support_mask_number(v_contact.external_id),
    'profile_name', v_contact.profile_name,
    'linked', v_contact.linked_user_id is not null,
    'blocked', v_contact.blocked, 'contact_id', v_contact.id,
    'window_expires_at', v_conv.window_expires_at,
    'window_open', coalesce(v_conv.window_expires_at > now(), false),
    'last_inbound_at', v_conv.last_inbound_at,
    'can_reply', public.support_channel_enabled('whatsapp_outbound'),
    'messages', v_msgs);
end $$;

-- ---------------------------------------------------------------------------
-- Console: reply. Window, idempotency and ticket state are enforced here, not in the UI.
-- ---------------------------------------------------------------------------
create function public.console_support_reply(
  p_conversation_id uuid, p_body text, p_client_token text, p_template text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role text;
  v_conv public.support_conversations;
  v_contact public.support_contacts;
  v_ticket public.console_support_tickets;
  v_existing uuid;
  v_text text;
  v_kind text := 'text';
  v_ref text;
  v_msg uuid;
begin
  v_role := public.console_assert('reply_support_conversations');
  if not public.support_channel_enabled('whatsapp_outbound') then raise exception 'channel_disabled' using errcode = '55000'; end if;
  if p_client_token is null or char_length(p_client_token) not between 8 and 80 then raise exception 'invalid_token' using errcode = '22023'; end if;

  select * into v_conv from public.support_conversations where id = p_conversation_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select id into v_existing from public.support_messages where conversation_id = v_conv.id and client_token = p_client_token;
  if v_existing is not null then return v_existing; end if;  -- double click: send once

  select * into v_contact from public.support_contacts where id = v_conv.contact_id;
  select * into v_ticket from public.console_support_tickets where id = v_conv.ticket_id for update;
  if v_conv.state <> 'open' then raise exception 'conversation_closed' using errcode = '22023'; end if;
  if v_contact.blocked then raise exception 'contact_blocked' using errcode = '22023'; end if;
  if v_contact.last_inbound_at is null then raise exception 'no_inbound_history' using errcode = '22023'; end if;  -- never message a number that has not messaged us
  if v_ticket.status in ('resolved', 'closed') then raise exception 'ticket_closed' using errcode = '22023'; end if;
  v_ref := 'T-' || lpad(v_ticket.ticket_no::text, 5, '0');

  if p_template is null then
    if v_conv.window_expires_at is null or v_conv.window_expires_at <= now() then raise exception 'window_closed' using errcode = '22023'; end if;
    v_text := btrim(coalesce(p_body, ''));
    if char_length(v_text) not between 1 and 1000 then raise exception 'invalid_body' using errcode = '22023'; end if;
  else
    select replace(body, '{{ref}}', v_ref) into v_text from public.support_templates
      where name = p_template and language = 'en' and approval_state = 'approved';
    if v_text is null then raise exception 'reply_template_unavailable' using errcode = '22023'; end if;
    v_kind := 'template';
  end if;

  insert into public.support_messages (conversation_id, direction, kind, body, status, sent_by, client_token)
    values (v_conv.id, 'out', v_kind, v_text, 'queued', auth.uid(), p_client_token) returning id into v_msg;
  insert into public.support_outbox (message_id) values (v_msg);
  update public.support_conversations set last_outbound_at = now() where id = v_conv.id;
  update public.console_support_tickets
     set updated_at = now(), status = case when status = 'open' then 'in_progress' else status end,
         assigned_to = coalesce(assigned_to, auth.uid())
   where id = v_ticket.id;
  insert into public.console_support_ticket_events (ticket_id, kind, actor_user_id, actor_role)
    values (v_ticket.id, 'staff_reply', auth.uid(), v_role);
  perform public.console_audit_internal(v_role, 'support.whatsapp.reply', 'ticket', v_ref, 'success',
    jsonb_build_object('message_id', v_msg, 'template', p_template));
  return v_msg;
end $$;

-- ---------------------------------------------------------------------------
-- Console: block / unblock a number, channel switches, attention summary
-- ---------------------------------------------------------------------------
create function public.console_support_contact_block(p_contact_id uuid, p_blocked boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text;
begin
  v_role := public.console_assert('manage_support_channels');
  update public.support_contacts set blocked = p_blocked where id = p_contact_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, case when p_blocked then 'support.contact_blocked' else 'support.contact_unblocked' end,
    'support_contact', left(p_contact_id::text, 8), 'success', '{}'::jsonb);
end $$;

create function public.console_support_channel_set(p_key text, p_enabled boolean) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_role text;
begin
  v_role := public.console_assert('manage_support_channels');
  update public.support_channel_controls set enabled = p_enabled, updated_by = auth.uid(), updated_at = now() where key = p_key;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'support.channel.set', 'support_channel', p_key, 'success',
    jsonb_build_object('enabled', p_enabled));
  return case when p_enabled then 'enabled' else 'disabled' end;
end $$;

create function public.console_support_whatsapp_summary() returns jsonb
language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  perform public.console_assert('manage_support_tickets');
  return jsonb_build_object(
    'controls', (select coalesce(jsonb_object_agg(key, enabled), '{}'::jsonb) from public.support_channel_controls),
    'awaiting_staff', (select count(*) from public.support_conversations c
        join public.console_support_tickets t on t.id = c.ticket_id
       where c.state = 'open' and t.status not in ('resolved', 'closed')
         and c.last_inbound_at is not null and (c.last_outbound_at is null or c.last_inbound_at > c.last_outbound_at)),
    'oldest_awaiting_since', (select min(c.last_inbound_at) from public.support_conversations c
        join public.console_support_tickets t on t.id = c.ticket_id
       where c.state = 'open' and t.status not in ('resolved', 'closed')
         and c.last_inbound_at is not null and (c.last_outbound_at is null or c.last_inbound_at > c.last_outbound_at)));
end $$;

-- ---------------------------------------------------------------------------
-- Ticket list: adds the channel and "awaiting staff" per row. Same shape otherwise.
-- ---------------------------------------------------------------------------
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
                 from (select status, count(*) as n from public.console_support_tickets group by status) c),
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
         where (p_status is null
                or (p_status = 'active' and k.status in ('open', 'in_progress', 'waiting', 'escalated'))
                or k.status = p_status)
           and (p_before is null or k.updated_at < p_before)
         order by k.updated_at desc
         limit v_limit
      ) t
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.console_support_conversation_get(uuid, boolean), public.console_support_reply(uuid, text, text, text),
  public.console_support_contact_block(uuid, boolean), public.console_support_channel_set(text, boolean),
  public.console_support_whatsapp_summary() from public, anon;
grant execute on function public.console_support_conversation_get(uuid, boolean), public.console_support_reply(uuid, text, text, text),
  public.console_support_contact_block(uuid, boolean), public.console_support_channel_set(text, boolean),
  public.console_support_whatsapp_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- Feature Management registry: show the three switches (replaces the 20270212 body + one key)
-- ---------------------------------------------------------------------------
create or replace function public.console_platform_controls()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_result jsonb;
begin
  v_role := public.console_assert('view_configuration');
  v_result := jsonb_build_object(
    'generated_at', now(),
    'notification_controls', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled, 'limit', limit_value,
                                          'note', note, 'updated_at', updated_at) order by key)
      from public.notification_controls), '[]'::jsonb),
    'partner_delivery', (select enabled from public.partner_delivery limit 1),
    'plan_enforcement', (select enforce from public.plan_enforcement_controls limit 1),
    'provider_controls', coalesce((
      select jsonb_agg(jsonb_build_object('provider', provider, 'enabled', enabled,
                                          'reconcile_entitlements', reconcile_entitlements) order by provider)
      from public.subscription_provider_controls), '[]'::jsonb),
    'referral_campaigns', jsonb_build_object(
      'total', (select count(*) from public.referral_campaigns),
      'enabled', (select count(*) from public.referral_campaigns where enabled
                    and starts_at <= now() and (ends_at is null or ends_at > now()))),
    'growth_presentations', coalesce((
      select jsonb_object_agg(status, n)
      from (select status, count(*) as n from public.growth_presentations group by status) g), '{}'::jsonb),
    'plan_limit_rules', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'kind', kind, 'max_count', max_count) order by plan, kind)
      from public.plan_limit_rules), '[]'::jsonb),
    'plan_assignments', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'workspaces', n) order by plan)
      from (select plan, count(*) as n from public.workspace_plans group by plan) p), '[]'::jsonb),
    'support_channels', coalesce((
      select jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled) order by key)
      from public.support_channel_controls), '[]'::jsonb)
  );
  insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, outcome, metadata)
  values (auth.uid(), v_role, 'platform_controls.viewed', 'platform_controls', 'success', '{}'::jsonb);
  return v_result;
end;
$$;

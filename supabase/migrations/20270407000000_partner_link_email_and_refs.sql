-- Advertiser enquiries: random references, and emailing a private link.
--
-- 1. References were E-00001, E-00002, ... which tells every enquirer how many
--    came before. They are now random and easy to read aloud: E-K7M-4QX, from
--    letters and digits that cannot be confused (no 0/O, 1/I/L, 2/Z, 5/S, 8/B, U/V).
-- 2. Staff can have the web app email a link they have just made. The database
--    checks the person and the link, caps sends per link, and records when it was
--    emailed. The address is never stored here, so deleting an enquiry still
--    removes someone's contact details for good.

create function public.partner_enquiry_new_ref()
  returns text
  language sql
  volatile
  set search_path = public
as $$
  -- Bytes 0-5 of a v4 UUID are random (the version and variant sit later).
  select 'E-' || substr(c, 1, 3) || '-' || substr(c, 4, 3)
  from (select string_agg(substr('CDFGHJKMNPQRTWXY34679', 1 + get_byte(u.b, i) % 21, 1), '' order by i) as c
        from (select uuid_send(gen_random_uuid()) as b) u, generate_series(0, 5) i) s;
$$;
revoke all on function public.partner_enquiry_new_ref() from public, anon, authenticated;
grant execute on function public.partner_enquiry_new_ref() to service_role;

-- The volatile default gives every existing enquiry its own reference.
alter table public.partner_enquiries add column ref text not null default public.partner_enquiry_new_ref();
alter table public.partner_enquiries add constraint partner_enquiries_ref_key unique (ref);

create or replace function public.partner_enquiry_submit(
  p_company text, p_contact_name text, p_email text, p_phone text, p_website text,
  p_kind text, p_wants_pricing boolean, p_message text, p_source text
)
  returns text
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_ref text;
begin
  -- A double click or a retry must not become two enquiries to answer.
  select ref into v_ref from public.partner_enquiries
   where email = lower(btrim(p_email)) and lower(company) = lower(btrim(p_company))
     and source = p_source and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  -- A reference already in use is simply drawn again.
  while v_ref is null loop
    insert into public.partner_enquiries
      (company, contact_name, email, phone, website, kind, wants_pricing, message, source)
    values (btrim(p_company), btrim(p_contact_name), lower(btrim(p_email)), nullif(btrim(p_phone), ''),
            nullif(btrim(p_website), ''), p_kind, coalesce(p_wants_pricing, false), nullif(btrim(p_message), ''), p_source)
    on conflict (ref) do nothing
    returning ref into v_ref;
  end loop;
  return v_ref;
end;
$$;

create or replace function public.console_partner_enquiry_list(p_status text default null, p_limit integer default 100)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  perform public.console_assert('manage_partners');
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select e.id, e.ref, e.company, e.contact_name, e.email, e.phone,
             e.website, e.kind, e.wants_pricing, e.message, e.source, e.status, e.staff_note, e.created_at
      from public.partner_enquiries e
      where p_status is null or e.status = p_status or (p_status = 'open' and e.status in ('new', 'contacted'))
      order by e.created_at desc
      limit greatest(1, least(coalesce(p_limit, 100), 200))
    ) t), '[]'::jsonb);
end;
$$;

create or replace function public.console_partner_enquiry_update(p_id uuid, p_status text, p_note text default null)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_ref text;
begin
  v_role := public.console_assert('manage_partners');
  if p_status is null or p_status not in ('new', 'contacted', 'invited', 'closed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  update public.partner_enquiries
     set status = p_status, staff_note = nullif(btrim(p_note), ''), handled_by = auth.uid(), updated_at = now()
   where id = p_id returning ref into v_ref;
  if v_ref is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.enquiry_updated', 'partner_enquiry',
    v_ref, 'success', jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.console_partner_enquiry_delete(p_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_ref text;
begin
  v_role := public.console_assert('manage_partners');
  delete from public.partner_enquiries where id = p_id returning ref into v_ref;
  if v_ref is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.enquiry_deleted', 'partner_enquiry', v_ref);
end;
$$;

alter table public.partner_enquiries drop column enquiry_no;

-- ---------------------------------------------------------------------------
-- Emailing a link
-- ---------------------------------------------------------------------------
alter table public.partner_invites
  add column email_attempts integer not null default 0,
  add column emailed_at timestamptz;

-- Called by the web app as the signed-in staff member, before it sends.
create function public.console_partner_link_email_begin(p_token_hash text, p_email text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_inv public.partner_invites;
begin
  perform public.console_assert('manage_partners');
  if p_email is null or char_length(p_email) > 254 or p_email !~ '^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  select * into v_inv from public.partner_invites
   where token_hash = p_token_hash and revoked_at is null and expires_at > now() for update;
  if v_inv.id is null then raise exception 'link_unavailable' using errcode = 'P0002'; end if;
  if v_inv.email_attempts >= 5 then raise exception 'too_many_emails' using errcode = '22023'; end if;
  update public.partner_invites set email_attempts = email_attempts + 1 where id = v_inv.id;
  return jsonb_build_object(
    'advertiser', (select name from public.partner_advertisers where id = v_inv.advertiser_id),
    'expires_at', v_inv.expires_at,
    -- Greeted by name only at the address that person gave us.
    'contact', (select contact_name from public.partner_enquiries where id = v_inv.enquiry_id and email = lower(btrim(p_email))));
end;
$$;

-- After the mail service accepted it. Audited without the address.
create function public.console_partner_link_email_sent(p_token_hash text)
  returns void
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_role text;
  v_adv uuid;
begin
  v_role := public.console_assert('manage_partners');
  update public.partner_invites set emailed_at = now()
   where token_hash = p_token_hash and email_attempts > 0 returning advertiser_id into v_adv;
  if v_adv is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public.console_audit_internal(v_role, 'partners.link_emailed', 'partner_advertiser', v_adv::text);
end;
$$;

revoke all on function public.console_partner_link_email_begin(text, text) from public, anon;
revoke all on function public.console_partner_link_email_sent(text) from public, anon;
grant execute on function public.console_partner_link_email_begin(text, text) to authenticated;
grant execute on function public.console_partner_link_email_sent(text) to authenticated;

create or replace function public.console_partner_invite_list()
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  stable
as $$
begin
  perform public.console_assert('manage_partners');
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at desc)
    from (
      select i.id, a.name as advertiser, a.kind, i.created_at, i.expires_at, i.last_used_at, i.emailed_at,
             case when i.revoked_at is not null then 'withdrawn' when i.expires_at <= now() then 'expired' else 'active' end as state,
             (select count(*) from public.partner_offers o where o.advertiser_id = a.id and o.submitted_via = 'partner' and o.status = 'draft') as drafts
      from public.partner_invites i join public.partner_advertisers a on a.id = i.advertiser_id
      order by i.created_at desc limit 100
    ) t), '[]'::jsonb);
end;
$$;

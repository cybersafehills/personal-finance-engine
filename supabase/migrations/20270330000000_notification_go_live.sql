-- Notifications go live.
--
-- 1. Owner decision: the second-person approval step is removed. Approval still
--    needs an Owner signing in through MFA (console_assert), and every decision
--    is audited. Submitting and approving may be done by the same Owner.
--    The separation-of-duties checks and the table backstops from
--    20270216000000 are dropped.
-- 2. Owner decision: every engagement campaign goes live. The seeded English
--    templates that pass the content rules are approved, and the campaigns that
--    have an approved template are set active. The master 'engagement' switch
--    is turned on.
-- 3. Kept off, on purpose:
--    - Kinyarwanda (rw) drafts stay drafts until a native speaker reviews them.
--      Campaigns fall back to English for those users.
--    - engagement_push stays off: no FCM/APNs credentials and no real-device
--      push test yet. Tips reach the in-app inbox only.
--    - subscription_notifications and capability.* stay off (pricing hold;
--      no billing provider connected).
--    - owner_test is already active and keeps its test_users audience.

-- ---------------------------------------------------------------------------
-- 1. Drop the second-person backstops
-- ---------------------------------------------------------------------------

alter table public.notification_templates drop constraint if exists notification_templates_approver_not_submitter;
alter table public.notification_campaigns drop constraint if exists notification_campaigns_approver_not_contributor;

-- The author-vs-approver CHECKs from 20270207000000 are unnamed; drop them by definition.
do $$
declare
  r record;
begin
  for r in
    select c.conname, c.conrelid::regclass::text as tbl
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.notification_templates'::regclass, 'public.notification_campaigns'::regclass)
      and pg_get_constraintdef(c.oid) like '%approved_by <> created_by%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end;
$$;

create or replace function public.console_notification_template_decide(
  p_id uuid,
  p_decision text,
  p_translation_reviewed boolean default false
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  t public.notification_templates;
begin
  v_role := public.console_assert('approve_notification_campaigns');
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into t from public.notification_templates where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if t.status <> 'pending_approval' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if p_decision = 'approve' then
    if t.locale <> 'en' and not coalesce(p_translation_reviewed, false) then
      raise exception 'translation_review_required' using errcode = '22023';
    end if;
    update public.notification_templates
      set status = 'approved', approved_by = auth.uid(), approved_at = now(),
          translation_reviewed = t.locale = 'en' or coalesce(p_translation_reviewed, false)
      where id = p_id;
  else
    update public.notification_templates set status = 'rejected' where id = p_id;
  end if;
  perform public.console_audit_internal(v_role, 'notification.template.' || p_decision, 'notification_template', p_id::text);
  return case p_decision when 'approve' then 'approved' else 'rejected' end;
end;
$$;

create or replace function public.console_notification_campaign_decide(p_campaign_key text, p_decision text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  c public.notification_campaigns;
begin
  v_role := public.console_assert('approve_notification_campaigns');
  if p_decision not in ('approve', 'reject') then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  select * into c from public.notification_campaigns where campaign_key = p_campaign_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> 'pending_approval' then raise exception 'invalid_transition' using errcode = '22023'; end if;
  if p_decision = 'approve' then
    update public.notification_campaigns
      set status = 'approved', approved_by = auth.uid(), approved_at = now(), updated_at = now()
      where campaign_key = p_campaign_key;
  else
    update public.notification_campaigns set status = 'rejected', updated_at = now()
      where campaign_key = p_campaign_key;
  end if;
  perform public.console_audit_internal(v_role, 'notification.campaign.' || p_decision, 'notification_campaign', p_campaign_key);
  return case p_decision when 'approve' then 'approved' else 'rejected' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Approve the English seed templates that pass the content rules
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in
    select t.id, t.template_key, t.campaign_key
    from public.notification_templates t
    where t.status = 'draft'
      and t.locale = 'en'
      and t.campaign_key in ('money_moments', 'fold_says', 'first_steps', 'we_miss_you', 'spending_changes', 'life_after_182')
      and cardinality(public.notification_template_problems(t.title, t.body, t.destination)) = 0
  loop
    update public.notification_templates
      set status = 'approved', approved_at = now(), translation_reviewed = true
      where id = r.id;
    insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
    values (null, 'migration', 'notification.template.approved', 'notification_template', r.id::text, 'success',
            jsonb_build_object('reason', 'owner_go_live_20270320', 'template_key', r.template_key));
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Campaigns with an approved template go active
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in
    select c.campaign_key
    from public.notification_campaigns c
    where c.status = 'draft'
      and c.campaign_key in ('money_moments', 'fold_says', 'first_steps', 'we_miss_you', 'spending_changes', 'life_after_182')
      and exists (
        select 1 from public.notification_templates t
        where t.campaign_key = c.campaign_key and t.status = 'approved' and t.locale = 'en')
  loop
    update public.notification_campaigns
      set status = 'active', approved_at = now(), updated_at = now()
      where campaign_key = r.campaign_key;
    insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
    values (null, 'migration', 'notification.campaign.activated', 'notification_campaign', r.campaign_key, 'success',
            jsonb_build_object('reason', 'owner_go_live_20270320'));
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Master switch on (in-app only; push and subscription switches untouched)
-- ---------------------------------------------------------------------------

update public.notification_controls set enabled = true, updated_at = now() where key = 'engagement';
insert into public.console_audit_events (actor_user_id, actor_role, action, target_type, target_id, outcome, metadata)
values (null, 'migration', 'notification.control.engagement_on', 'notification_control', 'engagement', 'success',
        jsonb_build_object('reason', 'owner_go_live_20270320'));

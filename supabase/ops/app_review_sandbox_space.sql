-- App Review sandbox Space: enable or disable. RUN BY THE OWNER, BY HAND, WITH DATABASE ACCESS.
--
-- This is an operations runbook, not a migration. It lives outside supabase/migrations so `supabase db push`
-- never runs it, and no workflow, cron or CI job calls it. Nothing here runs unless a person runs it.
--
--   psql "$DATABASE_URL" -v action=status  -f supabase/ops/app_review_sandbox_space.sql
--   psql "$DATABASE_URL" -v action=enable  -v review_workspace='<uuid>' -v review_email='<review account email>' -f supabase/ops/app_review_sandbox_space.sql
--   psql "$DATABASE_URL" -v action=disable -v review_workspace='<uuid>' -f supabase/ops/app_review_sandbox_space.sql
--
-- What `enable` does, and only this:
--   1. checks the Space is DEDICATED to the review account: the named email is its only active member and owner;
--   2. checks the Space has no production billing history (the database also refuses this independently);
--   3. adds the Space to billing_sandbox_spaces;
--   4. turns subscription_provider_controls.allow_sandbox on for Apple.
-- It does not create the account, add data, touch any other Space, or change any price or entitlement switch.
-- `disable` removes the Space and turns allow_sandbox off. Do it as soon as App Review finishes.
-- The same Space may stay allowlisted on STAGING indefinitely; production should be enabled only for the review window.
--
-- The review account must be created through normal sign-up with a password only (reviewers cannot receive SMS or OTP
-- in Rwanda) and given synthetic data only. See docs/billing/app-review-test-account.md.

\set ON_ERROR_STOP on
\if :{?action}
\else
  \echo 'action is required: status | enable | disable'
  \quit
\endif

select :'action' = 'status'  as is_status  \gset
select :'action' = 'enable'  as is_enable  \gset
select :'action' = 'disable' as is_disable \gset

\if :is_status
  select allow_sandbox from public.subscription_provider_controls where provider = 'apple';
  select '...' || right(workspace_id::text, 4) as space_ref, note, added_at from public.billing_sandbox_spaces order by added_at;
  \quit
\endif

\if :{?review_workspace}
\else
  \echo 'review_workspace is required for enable and disable'
  \quit
\endif

\if :is_enable
  \if :{?review_email}
  \else
    \echo 'review_email is required for enable'
    \quit
  \endif

  -- 1. The review account is the Space's only active member and its owner.
  select (
    (select count(*) from public.workspace_memberships where workspace_id = :'review_workspace'::uuid and status = 'active') = 1
    and exists (
      select 1 from public.workspace_memberships m join auth.users u on u.id = m.user_id
       where m.workspace_id = :'review_workspace'::uuid and m.role = 'owner' and m.status = 'active'
         and lower(u.email) = lower(:'review_email'))
  ) as dedicated \gset
  \if :dedicated
  \else
    \echo 'REFUSED: the Space is not dedicated to that review account (it must have exactly one active member, that owner).'
    \quit
  \endif

  -- 2. No production billing history. (The allowlist trigger refuses this too; this gives a clearer message first.)
  select exists (select 1 from public.verified_subscriptions where workspace_id = :'review_workspace'::uuid and environment = 'production') as has_production \gset
  \if :has_production
    \echo 'REFUSED: the Space has production billing history and can never be a sandbox Space.'
    \quit
  \endif

  begin;
  insert into public.billing_sandbox_spaces (workspace_id, note) values (:'review_workspace'::uuid, 'app review demo');
  update public.subscription_provider_controls set allow_sandbox = true where provider = 'apple';
  commit;
  \echo 'enabled: Space allowlisted and the Apple sandbox switch is ON. Run action=disable when review is over.'
\endif

\if :is_disable
  begin;
  delete from public.billing_sandbox_spaces where workspace_id = :'review_workspace'::uuid;
  update public.subscription_provider_controls set allow_sandbox = false where provider = 'apple';
  commit;
  \echo 'disabled: Space removed from the allowlist and the Apple sandbox switch is OFF.'
\endif

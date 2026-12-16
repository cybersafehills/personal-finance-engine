-- READ-ONLY verification pack for production. Nothing here writes. To be run by the owner
-- or by Codex with authorised access (this session's Supabase CLI account is refused, 403).
-- Counts and names only: no customer identifiers are selected.
set transaction read only;

-- 1. What the live entitlement gates see (ENTITLEMENTS_ENABLED is already true in Vercel prod).
select plan, assigned_by, count(*) as spaces, count(*) filter (where trial_ends_at is not null) as with_trial
from public.workspace_plans group by 1, 2 order by 1, 2;

-- 2. Spaces that exist but have NO workspace_plans row. If the gate treats a missing row as Free,
--    these are the Spaces that may already be refused features they use.
select count(*) as spaces_without_plan_row
from public.workspaces w left join public.workspace_plans p on p.workspace_id = w.id
where p.workspace_id is null;

-- 3. Features in use that the live gates would refuse on Free (shared Spaces, extra members).
select count(*) as free_spaces_with_more_than_one_member
from (select m.workspace_id from public.workspace_memberships m
      join public.workspace_plans p on p.workspace_id = m.workspace_id and p.plan = 'free'
      where m.status = 'active'
      group by 1 having count(*) > 1) t;

-- 4. Enforcement and provider switches (all expected false).
select * from public.plan_enforcement_controls;
select * from public.subscription_provider_controls;

-- 5. Applied migration inventory: confirm what is applied and that none of billing's versions are.
select version from supabase_migrations.schema_migrations
where version >= '20270216000000' order by 1;
select count(*) as billing_tables_present from information_schema.tables
where table_schema = 'public' and table_name like 'billing\_%';

-- 6. Scheduled jobs: no billing worker should exist.
select jobid, jobname, schedule, active from cron.job where jobname ilike '%billing%';

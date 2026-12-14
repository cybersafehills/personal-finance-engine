-- READ ONLY. Counts the household files that may hold another member's private
-- account. It is a single SELECT, so it changes nothing. Returns numbers only: no names, ids, amounts or descriptions. Run it
-- in the SQL editor; it needs no key. Set the cutoff to when the fix went live
-- (now() before then). Classification follows web/lib/household-remediation.ts.
with cutoff as (select now() as at),
household as (select id from public.workspaces where kind = 'household'),
people as (
  select workspace_id, created_by as user_id from public.statements
  union select workspace_id, created_by from public.export_jobs
  union select workspace_id, created_by from public.accountant_packages
),
unseen as (
  -- every household transaction, per creator, that the creator cannot see
  select p.workspace_id, p.user_id, t.id, t.occurred_at
  from people p
  join household h on h.id = p.workspace_id
  join public.transactions t on t.workspace_id = p.workspace_id
  where p.user_id is not null and (t.financial_source_id is null
     or t.financial_source_id not in (
       select public.visible_source_ids_for_user(p.workspace_id, p.user_id)))
),
hidden_accounts as (
  -- an accountant package cover counts every account of the Space
  select distinct p.workspace_id, p.user_id
  from people p
  join household h on h.id = p.workspace_id
  join public.accounts a on a.workspace_id = p.workspace_id
  where p.user_id is not null and (a.financial_source_id is null
     or a.financial_source_id not in (
       select public.visible_source_ids_for_user(p.workspace_id, p.user_id)))
),
statement_class as (
  select s.id,
    case
      when s.created_by is null then 'indeterminate'
      when exists (
        select 1 from public.statement_transactions l
        join public.transactions t on t.id = l.transaction_id
        where l.statement_id = s.id
          and (t.financial_source_id is null or t.financial_source_id not in (
            select public.visible_source_ids_for_user(s.workspace_id, s.created_by)))
      ) or exists (
        -- a requested account is named in the file even with no line from it
        select 1 from unnest(s.account_ids) a(id) where a.id not in (
          select public.visible_source_ids_for_user(s.workspace_id, s.created_by))
      ) then 'affected'
      when exists (
        select 1 from public.statement_transactions l
        where l.statement_id = s.id and l.transaction_id is null
      ) then 'indeterminate'
      else 'clean'
    end as exposure
  from public.statements s, cutoff c
  where s.workspace_id in (select id from household) and s.created_at < c.at
),
export_class as (
  select case
      when j.created_by is null then 'indeterminate'
      when exists (select 1 from unseen u
                   where u.workspace_id = j.workspace_id and u.user_id = j.created_by)
        then 'affected'
      else 'clean'
    end as exposure
  from public.export_jobs j, cutoff c
  where j.workspace_id in (select id from household)
    and j.created_at < c.at and j.storage_path is not null
),
package_class as (
  select case
      when p.created_by is null then 'indeterminate'
      when exists (select 1 from unseen u
                   where u.workspace_id = p.workspace_id and u.user_id = p.created_by
                     and u.occurred_at >= p.period_start - 1
                     and u.occurred_at < p.period_end + 2)
        or exists (select 1 from hidden_accounts a
                   where a.workspace_id = p.workspace_id and a.user_id = p.created_by)
        then 'affected'
      else 'clean'
    end as exposure
  from public.accountant_packages p, cutoff c
  where p.workspace_id in (select id from household)
    and p.created_at < c.at and p.storage_path is not null
)
select 'households' as item, 'total' as exposure, count(*) as n from household
union all
select 'households', 'with two or more active members', count(*) from (
  select workspace_id from public.workspace_memberships
  where status = 'active' and workspace_id in (select id from household)
  group by 1 having count(*) > 1) x
union all select 'statement', exposure, count(*) from statement_class group by 2
union all select 'export', exposure, count(*) from export_class group by 2
union all select 'accountant package', exposure, count(*) from package_class group by 2
union all
select 'statement pack', 'bundling an affected statement', count(*)
from public.statement_packs k
where k.workspace_id in (select id from household) and exists (
  select 1 from statement_class s
  where s.exposure <> 'clean' and s.id = any (k.statement_ids))
union all
select 'statement schedule', 'active rows', count(*) from public.statement_schedules
where workspace_id in (select id from household)
union all
-- copies sent outside OneLedger cannot be recalled
select 'external delivery destination', 'configured', count(*)
from public.integration_destinations
where workspace_id in (select id from household)
union all
select 'daily report', 'household runs (review only)', count(*) from public.report_runs
where workspace_id in (select id from household)
union all
select 'stored file', bucket_id, count(*) from storage.objects
where bucket_id in ('statement-artifacts', 'integration-exports',
                    'integration-accountant-packages',
                    -- not remediated by the script; counted so they are not missed
                    'integration-workbooks', 'report-artifacts')
group by bucket_id
order by 1, 2;

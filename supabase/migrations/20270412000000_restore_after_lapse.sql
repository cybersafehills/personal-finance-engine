-- Renewing a plan brings back the budgets and goals that the lapse archived (audit finding 014).
--
-- When a paid plan ends, pricing_reconcile_free_space (20270319000000) archives every budget and
-- active goal, because Free has none. Nothing recorded which ones it archived, so a person who paid
-- again had to find and reopen each one, and could not tell them from the ones they archived themselves.
--
-- Now the lapse writes down what it archives, and the next paid plan reopens exactly those, up to what
-- that plan allows. Whatever does not fit stays archived and on record for a later, larger plan.
-- Nothing here can make a purchase fail. Additive: no existing table or caller changes.
-- Accounts are out of scope: they are financial records with their own reopen path.

-- 1. What a lapse archived --------------------------------------------------------------------
create table public.plan_lapse_archives (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  budget_id uuid unique references public.budgets (id) on delete cascade,
  goal_id uuid unique references public.financial_goals (id) on delete cascade,
  previous_status text not null check (previous_status in ('active', 'draft')),
  archived_at timestamptz not null default now(),
  constraint plan_lapse_archives_one_item check (num_nonnulls(budget_id, goal_id) = 1)
);
create index plan_lapse_archives_workspace_idx on public.plan_lapse_archives (workspace_id);
alter table public.plan_lapse_archives enable row level security;
select public.enforce_session_assurance_on('public.plan_lapse_archives');
revoke all on public.plan_lapse_archives from public, anon, authenticated, service_role;
grant select on public.plan_lapse_archives to service_role;
comment on table public.plan_lapse_archives is
  'Budgets and goals archived because a paid plan ended, so the next paid plan can reopen them. A row goes when its item is reopened, by the plan or by a person. Written only by the plan functions.';

-- 2. Record while archiving -------------------------------------------------------------------
-- Same body as 20270319000000, plus the record. A Space that is being deleted (its row is already gone
-- while this trigger runs) is left alone: there is nothing to keep, and a record could not point at it.
create or replace function public.pricing_reconcile_free_space(p_workspace uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.four_plan_enabled() then return; end if;
  if not exists (select 1 from public.workspaces where id=p_workspace) then return; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  if coalesce(public.workspace_effective_plan(p_workspace),'free') <> 'free' then return; end if;
  update public.accounts set is_active=false,is_primary=false,archived_at=coalesce(archived_at,now())
    where workspace_id=p_workspace and is_active and archived_at is null and id<> (
      select id from public.accounts where workspace_id=p_workspace and is_active and archived_at is null order by is_primary desc,created_at,id limit 1
    );
  insert into public.plan_lapse_archives(workspace_id,budget_id,previous_status)
    select workspace_id,id,status from public.budgets where workspace_id=p_workspace and status in ('active','draft')
    on conflict (budget_id) do update set previous_status=excluded.previous_status,archived_at=now();
  insert into public.plan_lapse_archives(workspace_id,goal_id,previous_status)
    select workspace_id,id,status from public.financial_goals where workspace_id=p_workspace and status='active'
    on conflict (goal_id) do update set previous_status=excluded.previous_status,archived_at=now();
  update public.budgets set status='archived' where workspace_id=p_workspace and status in ('active','draft');
  update public.financial_goals set status='archived' where workspace_id=p_workspace and status='active';
end $$;

-- 3. Reopen when the Space is on a paid plan again ----------------------------------------------
-- Newest first, so the ones in use when the plan ended win when not all of them fit. The normal limit and
-- validation triggers still decide each one, and one refusal (no room, another active budget in that
-- currency, allocations that no longer add up) skips that item only.
create function public.pricing_restore_after_lapse(p_workspace uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare item record; restored integer := 0; done integer;
begin
  if not public.four_plan_enabled() then return 0; end if;
  if not exists (select 1 from public.plan_lapse_archives where workspace_id=p_workspace) then return 0; end if;
  perform 1 from public.workspace_plans where workspace_id=p_workspace for update;
  if coalesce(public.workspace_effective_plan(p_workspace),'free') = 'free' then return 0; end if;
  for item in
    select r.budget_id,r.goal_id,r.previous_status from public.plan_lapse_archives r
      left join public.budgets b on b.id=r.budget_id left join public.financial_goals g on g.id=r.goal_id
      where r.workspace_id=p_workspace
      order by (r.previous_status='active') desc,coalesce(b.created_at,g.created_at) desc,r.id desc
  loop
    begin
      if item.budget_id is not null then
        update public.budgets set status=item.previous_status where id=item.budget_id and workspace_id=p_workspace and status='archived';
      else
        update public.financial_goals set status=item.previous_status where id=item.goal_id and workspace_id=p_workspace and status='archived';
      end if;
      get diagnostics done = row_count;
      restored := restored + done;
    exception when others then null; -- it stays archived, and on record for a later plan
    end;
  end loop;
  return restored;
end $$;

-- An item that stops being archived, by this or by a person, is no longer the lapse's to reopen: if the
-- person archives it again later, that is their choice and it stays archived.
create function public.plan_lapse_archives_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='budgets' then delete from public.plan_lapse_archives where budget_id=new.id;
  else delete from public.plan_lapse_archives where goal_id=new.id; end if;
  return null;
end $$;
create trigger budgets_forget_lapse_archive after update of status on public.budgets
  for each row when (old.status='archived' and new.status<>'archived') execute function public.plan_lapse_archives_forget();
create trigger financial_goals_forget_lapse_archive after update of status on public.financial_goals
  for each row when (old.status='archived' and new.status<>'archived') execute function public.plan_lapse_archives_forget();

-- 4. The same plan, grant and reward triggers as before now do both directions ---------------------
create or replace function public.pricing_reconcile_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='plan_enforcement_controls' then if new.four_plan_enabled and not old.four_plan_enabled then perform public.pricing_reconcile_free_spaces(); end if;
  elsif tg_op='DELETE' then perform public.pricing_reconcile_free_space(old.workspace_id);
  else
    perform public.pricing_reconcile_free_space(new.workspace_id);
    perform public.pricing_restore_after_lapse(new.workspace_id);
  end if;
  return null;
end $$;

revoke all on function public.pricing_restore_after_lapse(uuid), public.plan_lapse_archives_forget() from public, anon, authenticated, service_role;

-- A deliberately small experiment surface: approved introductory messaging only.
-- No prices, trials, permissions, disclosures or arbitrary executable configuration.
create table public.growth_presentations (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(name) between 3 and 80),
  treatment_percent integer not null check(treatment_percent between 0 and 50),
  status text not null default 'draft' check(status in ('draft','active','stopped')),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index growth_one_active_presentation on public.growth_presentations((status)) where status='active';
alter table public.growth_presentations enable row level security;
revoke all on public.growth_presentations from anon,authenticated;
insert into public.console_role_permissions(role,permission) values('platform_owner','manage_growth_presentation'),('platform_admin','manage_growth_presentation') on conflict do nothing;

create function public.console_growth_presentations() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
begin
  perform public.console_assert('view_aggregate_metrics');
  return (select coalesce(jsonb_agg(to_jsonb(s)),'[]') from (select id,name,treatment_percent,status,created_at from public.growth_presentations order by created_at desc) s);
end $$;
revoke all on function public.console_growth_presentations() from public,anon;
grant execute on function public.console_growth_presentations() to authenticated;

create function public.console_create_growth_presentation(p_name text,p_percent integer) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare r text; result uuid;
begin
  r:=public.console_assert('manage_growth_presentation');
  insert into public.growth_presentations(name,treatment_percent,created_by) values(p_name,p_percent,auth.uid()) returning id into result;
  perform public.console_audit_internal(r,'growth.presentation.drafted','growth_presentation',result::text,'success',jsonb_build_object('treatment_percent',p_percent));
  return result;
end $$;
revoke all on function public.console_create_growth_presentation(text,integer) from public,anon;
grant execute on function public.console_create_growth_presentation(text,integer) to authenticated;

create function public.console_set_growth_presentation(p_id uuid,p_status text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare r text; item public.growth_presentations;
begin
  r:=public.console_assert('manage_growth_presentation');
  -- Fixed transaction lock serializes publication/rollback without using customer rows.
  perform pg_advisory_xact_lock(726391004);
  select * into item from public.growth_presentations where id=p_id for update;
  if not found or p_status is null or p_status not in ('active','stopped') then raise exception 'invalid_presentation' using errcode='22023'; end if;
  if p_status='active' then
    if item.created_by is null or item.created_by=auth.uid() then raise exception 'different_approver_required' using errcode='42501'; end if;
    update public.growth_presentations set status='stopped' where status='active' and id<>p_id;
  end if;
  update public.growth_presentations set status=p_status,approved_by=case when p_status='active' then auth.uid() else approved_by end where id=p_id;
  perform public.console_audit_internal(r,'growth.presentation.'||p_status,'growth_presentation',p_id::text,'success','{}');
end $$;
revoke all on function public.console_set_growth_presentation(uuid,text) from public,anon;
grant execute on function public.console_set_growth_presentation(uuid,text) to authenticated;

create function public.get_growth_presentation() returns jsonb
language plpgsql security definer set search_path=public,pg_temp stable as $$
declare item public.growth_presentations; bucket integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  select * into item from public.growth_presentations where status='active';
  if not found then return null; end if;
  bucket:=((hashtextextended(auth.uid()::text||item.id::text,0)&2147483647)%100)::integer;
  return jsonb_build_object('id',item.id,'variant',case when bucket<item.treatment_percent then 'value' else 'control' end);
end $$;
revoke all on function public.get_growth_presentation() from public,anon;
grant execute on function public.get_growth_presentation() to authenticated;
